use crate::contract::{ActionId, ACTION_SCHEMAS_JSON};

pub struct CommandRegistry {
    enabled: u32,
}

impl CommandRegistry {
    pub fn bitmap_player() -> Self {
        let mut registry = Self { enabled: 0 };
        for action in [
            ActionId::MoveForward,
            ActionId::MoveBackward,
            ActionId::StrafeLeft,
            ActionId::StrafeRight,
            ActionId::Look,
            ActionId::Jump,
            ActionId::Crouch,
            ActionId::Sprint,
            ActionId::ToggleHud,
        ] {
            registry.register(action);
        }
        registry
    }

    pub fn register(&mut self, action: ActionId) {
        self.enabled |= action.bit();
    }

    pub fn has(&self, action: ActionId) -> bool {
        self.enabled & action.bit() != 0
    }

    pub fn schemas_json(&self) -> &'static str {
        ACTION_SCHEMAS_JSON
    }
}
