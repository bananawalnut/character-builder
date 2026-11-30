use crate::command::CommandRegistry;
use crate::contract::{
    ActionId, Facing, IInteractable, IState, InteractionData, InteractionId, InteractionRequest,
    InteractionResult, PlayerAction, PlayerPose, ResultCode, Vec2,
};
use crate::entity::{Entity, TRAIT_SPRINTING};

#[derive(Clone, Copy)]
pub struct Bounds2D {
    pub min_x: f32,
    pub max_x: f32,
    pub min_y: f32,
    pub max_y: f32,
}

impl IInteractable for Player {
    fn id(&self) -> &str {
        "player-01"
    }

    fn position(&self) -> Vec2 {
        self.pose().position
    }

    fn radius(&self) -> f32 {
        1.0
    }

    fn get_interactions(&self) -> &[InteractionId] {
        &[
            InteractionId::CharacterClick,
            InteractionId::CharacterDropRegistered,
        ]
    }

    fn interact(&self, request: InteractionRequest) -> InteractionResult {
        if IInteractable::get_interactions(self).contains(&request.action) {
            InteractionResult::success()
        } else {
            InteractionResult::failure(ResultCode::InteractionNotFound)
        }
    }
}

pub struct GameplayState;

impl IState for GameplayState {
    fn available_actions(&self) -> u32 {
        ActionId::MoveForward.bit()
            | ActionId::MoveBackward.bit()
            | ActionId::StrafeLeft.bit()
            | ActionId::StrafeRight.bit()
            | ActionId::Look.bit()
            | ActionId::Jump.bit()
            | ActionId::Crouch.bit()
            | ActionId::Sprint.bit()
            | ActionId::ToggleHud.bit()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PhysicsPhase {
    Grounded,
    Rising,
    Falling,
    Landed,
}

pub struct Player {
    pub entity: Entity<GameplayState>,
    pub command_registry: CommandRegistry,
    pub elevation: f32,
    pub vertical_velocity: f32,
    pub grounded: bool,
    pub hud_visible: bool,
    bounds: Bounds2D,
}

impl Player {
    pub fn new(pose: PlayerPose, bounds: Bounds2D) -> Self {
        Self {
            entity: Entity::new("player-01", GameplayState, pose),
            command_registry: CommandRegistry::bitmap_player(),
            elevation: 0.0,
            vertical_velocity: 0.0,
            grounded: true,
            hud_visible: true,
            bounds,
        }
    }

    pub fn pose(&self) -> PlayerPose {
        self.entity.pose
    }

    pub fn get_state(&self) -> PlayerPose {
        self.pose()
    }

    pub fn get_interactions(&self) -> &'static str {
        self.command_registry.schemas_json()
    }

    pub fn set_state(&mut self, pose: PlayerPose) {
        self.set_pose(pose);
    }

    pub fn set_pose(&mut self, pose: PlayerPose) {
        self.entity.pose = PlayerPose {
            position: Vec2::new(
                pose.position.x.clamp(self.bounds.min_x, self.bounds.max_x),
                pose.position.y.clamp(self.bounds.min_y, self.bounds.max_y),
            ),
            facing: pose.facing,
        };
    }

    pub fn set_facing(&mut self, facing: Facing) {
        self.entity.pose.facing = facing;
    }

    pub fn sprinting(&self) -> bool {
        self.entity.has_trait(TRAIT_SPRINTING)
    }

    pub fn act(&mut self, action: PlayerAction) -> InteractionResult {
        if !self.command_registry.has(action.id)
            || self.entity.get_state().available_actions() & action.id.bit() == 0
        {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }

        match action.id {
            ActionId::MoveForward => {
                self.entity.pose.position.y =
                    (self.entity.pose.position.y - action.value).max(self.bounds.min_y);
                self.entity.pose.facing = Facing::Up;
            }
            ActionId::MoveBackward => {
                self.entity.pose.position.y =
                    (self.entity.pose.position.y + action.value).min(self.bounds.max_y);
                self.entity.pose.facing = Facing::Down;
            }
            ActionId::StrafeLeft => {
                self.entity.pose.position.x =
                    (self.entity.pose.position.x - action.value).max(self.bounds.min_x);
                self.entity.pose.facing = Facing::Left;
            }
            ActionId::StrafeRight => {
                self.entity.pose.position.x =
                    (self.entity.pose.position.x + action.value).min(self.bounds.max_x);
                self.entity.pose.facing = Facing::Right;
            }
            ActionId::Look => self.entity.pose.facing = Facing::from_code(action.value),
            ActionId::Jump => {
                if !self.grounded {
                    return InteractionResult::failure(ResultCode::AlreadyAirborne);
                }
                self.grounded = false;
                self.vertical_velocity = action.value.max(0.0);
            }
            ActionId::Crouch => {}
            ActionId::Sprint => self.entity.set_trait(TRAIT_SPRINTING, action.value >= 0.5),
            ActionId::ToggleHud => self.hud_visible = !self.hud_visible,
        }
        InteractionResult::success()
    }

    pub fn interact(&self, data: InteractionData<'_>) -> InteractionResult {
        if self.pose().position.distance(data.target.position()) > data.target.radius() {
            return InteractionResult::failure(ResultCode::TooFar);
        }
        if !data.target.get_interactions().contains(&data.action) {
            return InteractionResult::failure(ResultCode::InteractionNotFound);
        }
        data.target.interact(crate::contract::InteractionRequest {
            action: data.action,
            actor_position: self.pose().position,
            actor_level: 0,
        })
    }

    pub fn update_physics(&mut self, delta_seconds: f32, gravity: f32) -> PhysicsPhase {
        if self.grounded {
            return PhysicsPhase::Grounded;
        }
        self.vertical_velocity -= gravity * delta_seconds;
        self.elevation += self.vertical_velocity * delta_seconds;
        if self.elevation <= 0.0 {
            self.elevation = 0.0;
            self.vertical_velocity = 0.0;
            self.grounded = true;
            PhysicsPhase::Landed
        } else if self.vertical_velocity < 0.0 {
            PhysicsPhase::Falling
        } else {
            PhysicsPhase::Rising
        }
    }
}
