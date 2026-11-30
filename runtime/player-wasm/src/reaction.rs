use std::collections::VecDeque;

use crate::contract::{AnimationId, InteractionId, InteractionResult, ResultCode};

pub const MAX_REACTION_STEPS: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ReactionStep {
    pub animation: AnimationId,
    pub duration_ms: f32,
}

impl ReactionStep {
    pub const fn new(animation: AnimationId, duration_ms: f32) -> Self {
        Self {
            animation,
            duration_ms,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct ReactionChain {
    pub interaction: InteractionId,
    steps: Vec<ReactionStep>,
}

impl ReactionChain {
    pub fn on(interaction: InteractionId) -> Self {
        Self {
            interaction,
            steps: Vec::new(),
        }
    }

    pub fn then(mut self, animation: AnimationId, duration_ms: f32) -> Self {
        if self.steps.len() < MAX_REACTION_STEPS {
            self.steps
                .push(ReactionStep::new(animation, duration_ms.max(1.0)));
        }
        self
    }

    pub fn steps(&self) -> &[ReactionStep] {
        &self.steps
    }

    pub fn clear(&mut self) {
        self.steps.clear();
    }

    pub fn push(&mut self, step: ReactionStep) -> InteractionResult {
        if self.steps.len() >= MAX_REACTION_STEPS {
            return InteractionResult::failure(ResultCode::ReactionChainFull);
        }
        self.steps.push(step);
        InteractionResult::success()
    }
}

#[derive(Clone)]
pub struct ReactionRegistry {
    chains: Vec<ReactionChain>,
}

impl Default for ReactionRegistry {
    fn default() -> Self {
        Self::with_defaults()
    }
}

impl ReactionRegistry {
    pub fn with_defaults() -> Self {
        Self {
            chains: vec![
                ReactionChain::on(InteractionId::CharacterClick)
                    .then(AnimationId::BlinkLookAround, 2440.0)
                    .then(AnimationId::Happy, 760.0),
                ReactionChain::on(InteractionId::CharacterDropRegistered)
                    .then(AnimationId::Startled, 760.0)
                    .then(AnimationId::TailSwish, 1080.0),
            ],
        }
    }

    pub fn chain(&self, interaction: InteractionId) -> Option<&ReactionChain> {
        self.chains
            .iter()
            .find(|chain| chain.interaction == interaction)
    }

    fn chain_mut(&mut self, interaction: InteractionId) -> Option<&mut ReactionChain> {
        self.chains
            .iter_mut()
            .find(|chain| chain.interaction == interaction)
    }

    pub fn clear(&mut self, interaction: InteractionId) -> InteractionResult {
        let Some(chain) = self.chain_mut(interaction) else {
            return InteractionResult::failure(ResultCode::InteractionNotFound);
        };
        chain.clear();
        InteractionResult::success()
    }

    pub fn append(
        &mut self,
        interaction: InteractionId,
        animation: AnimationId,
        duration_ms: f32,
    ) -> InteractionResult {
        let Some(chain) = self.chain_mut(interaction) else {
            return InteractionResult::failure(ResultCode::InteractionNotFound);
        };
        chain.push(ReactionStep::new(animation, duration_ms.max(1.0)))
    }

    pub fn queue(&self, interaction: InteractionId) -> Option<VecDeque<ReactionStep>> {
        let chain = self.chain(interaction)?;
        if chain.steps().is_empty() {
            return None;
        }
        Some(chain.steps().iter().copied().collect())
    }
}
