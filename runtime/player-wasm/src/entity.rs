use crate::contract::{
    IInteractable, IState, InteractionId, InteractionRequest, InteractionResult, PlayerPose,
    ResultCode, Vec2,
};

pub const TRAIT_SPRINTING: u32 = 1;

pub struct Entity<S: IState> {
    id: &'static str,
    pub state: S,
    pub pose: PlayerPose,
    traits: u32,
}

impl<S: IState> Entity<S> {
    pub fn new(id: &'static str, mut state: S, pose: PlayerPose) -> Self {
        state.enter();
        Self {
            id,
            state,
            pose,
            traits: 0,
        }
    }

    pub fn set_state(&mut self, mut state: S) {
        self.state.exit();
        state.enter();
        self.state = state;
    }

    pub fn get_state(&self) -> &S {
        &self.state
    }

    pub fn update(&mut self) {
        self.state.update();
    }

    pub fn set_trait(&mut self, flag: u32, active: bool) {
        if active {
            self.traits |= flag;
        } else {
            self.traits &= !flag;
        }
    }

    pub fn has_trait(&self, flag: u32) -> bool {
        self.traits & flag != 0
    }
}

impl<S: IState> IInteractable for Entity<S> {
    fn id(&self) -> &str {
        self.id
    }

    fn position(&self) -> Vec2 {
        self.pose.position
    }

    fn radius(&self) -> f32 {
        0.0
    }

    fn get_interactions(&self) -> &[InteractionId] {
        &[]
    }

    fn interact(&self, _request: InteractionRequest) -> InteractionResult {
        InteractionResult::failure(ResultCode::InteractionNotFound)
    }
}
