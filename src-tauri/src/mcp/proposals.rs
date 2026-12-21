//! Human-in-the-loop staged write approval queue for MCP agents.
//!
//! When a shared SQL connection is in `WriteMode::StagedApproval`, valid writes
//! pause here until a human clicks Approve (`⌘S`) or Reject inside Gridbolt (or
//! until the approval timeout expires). `ProposalGuard` guarantees a timed-out
//! or cancelled agent call never leaves a stale executable entry behind.

use std::collections::VecDeque;
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use serde::Serialize;
use tokio::sync::oneshot;

use crate::lk;

pub const MAX_PENDING_PROPOSALS: usize = 16;
pub const DEFAULT_APPROVAL_TIMEOUT: Duration = Duration::from_secs(300);
pub const PROPOSALS_CHANGED_EVENT: &str = "mcp:proposals-changed";

#[derive(Debug, Clone, Serialize)]
pub struct StagedProposal {
    pub id: String,
    pub conn_id: String,
    pub conn_name: String,
    pub engine: String,
    pub database: String,
    pub client: String,
    pub sql: String,
    pub reason: Option<String>,
    pub explain: Option<String>,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ApprovedProposalResult {
    pub proposal_id: String,
    pub status: String,
    pub rows_affected: u64,
    pub columns: Vec<String>,
    pub rows: Vec<Vec<Option<String>>>,
    pub truncated: bool,
    pub ms: u64,
}

#[derive(Debug, Clone)]
pub enum ProposalDecision {
    Approved(ApprovedProposalResult),
    Rejected { reason: Option<String> },
    Failed(String),
}

struct PendingEntry {
    proposal: StagedProposal,
    tx: oneshot::Sender<ProposalDecision>,
}

#[derive(Default)]
pub struct ProposalQueue {
    inner: Mutex<VecDeque<PendingEntry>>,
}

/// Removes a staged proposal from its queue on drop if it was never taken by a
/// human Approve/Reject action (for example on timeout or client disconnect).
pub struct ProposalGuard {
    queue: Arc<ProposalQueue>,
    id: String,
    armed: bool,
}

impl ProposalGuard {
    pub fn disarm(&mut self) {
        self.armed = false;
    }
}

impl Drop for ProposalGuard {
    fn drop(&mut self) {
        if self.armed {
            lk(&self.queue.inner).retain(|e| e.proposal.id != self.id);
        }
    }
}

static GLOBAL_QUEUE: LazyLock<Arc<ProposalQueue>> = LazyLock::new(|| Arc::new(ProposalQueue::default()));

pub fn global() -> &'static Arc<ProposalQueue> {
    &GLOBAL_QUEUE
}

impl ProposalQueue {
    pub fn new() -> Arc<Self> {
        Arc::new(Self::default())
    }

    pub fn stage(
        self: &Arc<Self>,
        proposal: StagedProposal,
    ) -> Result<(oneshot::Receiver<ProposalDecision>, ProposalGuard), String> {
        let mut q = lk(&self.inner);
        if q.len() >= MAX_PENDING_PROPOSALS {
            return Err(format!(
                "Too many pending agent write proposals ({MAX_PENDING_PROPOSALS} max). \
                 Approve or reject existing proposals in Gridbolt first."
            ));
        }
        let id = proposal.id.clone();
        let (tx, rx) = oneshot::channel();
        q.push_back(PendingEntry { proposal, tx });
        Ok((
            rx,
            ProposalGuard {
                queue: self.clone(),
                id,
                armed: true,
            },
        ))
    }

    /// Snapshot pending proposals oldest-first.
    pub fn list(&self) -> Vec<StagedProposal> {
        lk(&self.inner).iter().map(|e| e.proposal.clone()).collect()
    }

    /// Atomically remove and return a proposal + its decision channel so two
    /// concurrent Approve/Reject clicks cannot execute the same write twice.
    pub fn take(&self, id: &str) -> Result<(StagedProposal, oneshot::Sender<ProposalDecision>), String> {
        let mut q = lk(&self.inner);
        let pos = q
            .iter()
            .position(|e| e.proposal.id == id)
            .ok_or_else(|| format!("Proposal `{id}` is no longer pending."))?;
        let entry = q.remove(pos).expect("position validated");
        Ok((entry.proposal, entry.tx))
    }

    /// Atomically remove a pending proposal and deliver a rejection verdict to
    /// the waiting agent.
    pub fn reject(&self, id: &str, reason: Option<String>) -> Result<StagedProposal, String> {
        let (proposal, tx) = self.take(id)?;
        let _ = tx.send(ProposalDecision::Rejected { reason });
        Ok(proposal)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(id: &str) -> StagedProposal {
        StagedProposal {
            id: id.into(),
            conn_id: "c1".into(),
            conn_name: "Local".into(),
            engine: "sqlite".into(),
            database: "app.db".into(),
            client: "claude".into(),
            sql: format!("UPDATE t SET x = 1 WHERE id = '{id}'"),
            reason: Some("fix".into()),
            explain: None,
            created_at_ms: 1,
        }
    }

    #[test]
    fn queue_lists_oldest_first_and_enforces_cap() {
        let q = ProposalQueue::new();
        let mut guards = Vec::new();
        for i in 0..MAX_PENDING_PROPOSALS {
            let (_rx, g) = q.stage(sample(&format!("p{i}"))).unwrap();
            guards.push(g);
        }
        assert_eq!(q.list().len(), MAX_PENDING_PROPOSALS);
        assert_eq!(q.list()[0].id, "p0");
        assert_eq!(q.list()[MAX_PENDING_PROPOSALS - 1].id, format!("p{}", MAX_PENDING_PROPOSALS - 1));
        assert!(q.stage(sample("overflow")).is_err());
    }

    #[test]
    fn take_is_atomic_and_reject_delivers_verdict() {
        let q = ProposalQueue::new();
        let (_rx1, _g1) = q.stage(sample("a")).unwrap();
        let (rx2, _g2) = q.stage(sample("b")).unwrap();

        let (p, _tx) = q.take("a").unwrap();
        assert_eq!(p.id, "a");
        assert!(q.take("a").is_err(), "second take must fail");

        let rejected = q.reject("b", Some("unsafe".into())).unwrap();
        assert_eq!(rejected.id, "b");
        let verdict = rx2.blocking_recv().unwrap();
        assert!(matches!(verdict, ProposalDecision::Rejected { reason: Some(r) } if r == "unsafe"));
        assert!(q.list().is_empty());
    }

    #[test]
    fn dropping_guard_removes_unclaimed_proposal() {
        let q = ProposalQueue::new();
        {
            let (_rx, _guard) = q.stage(sample("ephemeral")).unwrap();
            assert_eq!(q.list().len(), 1);
        }
        assert!(q.list().is_empty());
    }
}
