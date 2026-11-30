use crate::contract::{
    IInteractable, InteractionId, InteractionRequest, InteractionResult, ResultCode, Vec2,
};

pub const MAX_OBJECT_INTERACTIONS: usize = 64;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ObjectInteraction {
    pub id: InteractionId,
    pub tier: u32,
    pub minimum_level: u32,
}

pub struct InteractableObject {
    id: String,
    position: Vec2,
    radius: f32,
    interactions: Vec<ObjectInteraction>,
    interaction_ids: Vec<InteractionId>,
}

impl InteractableObject {
    pub fn new(id: impl Into<String>, position: Vec2, radius: f32) -> Self {
        Self {
            id: id.into(),
            position,
            radius: radius.max(0.0),
            interactions: Vec::new(),
            interaction_ids: Vec::new(),
        }
    }

    pub fn clear_interactions(&mut self) {
        self.interactions.clear();
        self.interaction_ids.clear();
    }

    pub fn register_interaction(
        &mut self,
        id: InteractionId,
        tier: u32,
        minimum_level: u32,
    ) -> InteractionResult {
        if let Some(existing) = self
            .interactions
            .iter_mut()
            .find(|interaction| interaction.id == id)
        {
            existing.tier = tier;
            existing.minimum_level = minimum_level;
            return InteractionResult::success();
        }
        if self.interactions.len() >= MAX_OBJECT_INTERACTIONS {
            return InteractionResult::failure(ResultCode::InteractionRegistryFull);
        }
        self.interactions.push(ObjectInteraction {
            id,
            tier,
            minimum_level,
        });
        self.interaction_ids.push(id);
        InteractionResult::success()
    }

    pub fn definitions(&self) -> &[ObjectInteraction] {
        &self.interactions
    }
}

impl IInteractable for InteractableObject {
    fn id(&self) -> &str {
        &self.id
    }

    fn position(&self) -> Vec2 {
        self.position
    }

    fn radius(&self) -> f32 {
        self.radius
    }

    fn get_interactions(&self) -> &[InteractionId] {
        &self.interaction_ids
    }

    fn interact(&self, request: InteractionRequest) -> InteractionResult {
        let Some(definition) = self
            .interactions
            .iter()
            .find(|interaction| interaction.id == request.action)
        else {
            return InteractionResult::failure(ResultCode::InteractionNotFound);
        };
        if request.actor_level < definition.minimum_level {
            return InteractionResult::failure(ResultCode::InteractionLocked);
        }
        InteractionResult::success()
    }
}
