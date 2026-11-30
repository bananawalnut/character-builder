mod behavior;
mod command;
mod contract;
mod controller;
mod entity;
mod object;
mod player;
mod reaction;

pub use behavior::{PositionState, TransitionState};
pub use command::CommandRegistry;
pub use contract::{IInteractable, IState, InteractionData, PlayerAction};
pub use controller::{BitmapGameplayController, DemoInteractable};
pub use entity::Entity;
pub use object::{InteractableObject, ObjectInteraction};
pub use player::{GameplayState, Player};
pub use reaction::{ReactionChain, ReactionRegistry, ReactionStep};

use std::sync::{Mutex, OnceLock};

use behavior::BEHAVIOR_PROFILE_JSON;
use contract::{
    ActionId, AnimationId, InteractionId, PlayerAction as RuntimeAction, ResultCode, SessionRole,
    Vec2, ACTION_SCHEMAS_JSON, ANIMATION_GRAPHS_JSON, CHARACTER_INTERACTIONS_JSON, PLAYER_CONTRACT,
};
use controller::ConfigKey;

static RUNTIME: OnceLock<Mutex<BitmapGameplayController>> = OnceLock::new();
static OBJECT_RUNTIME: OnceLock<Mutex<InteractableObject>> = OnceLock::new();

fn runtime() -> std::sync::MutexGuard<'static, BitmapGameplayController> {
    RUNTIME
        .get_or_init(|| Mutex::new(BitmapGameplayController::new()))
        .lock()
        .unwrap_or_else(|error| error.into_inner())
}

fn object_runtime() -> std::sync::MutexGuard<'static, InteractableObject> {
    OBJECT_RUNTIME
        .get_or_init(|| {
            Mutex::new(InteractableObject::new(
                "object-pack-preview",
                Vec2::new(0.0, 0.0),
                1.0,
            ))
        })
        .lock()
        .unwrap_or_else(|error| error.into_inner())
}

fn result_code(result: contract::InteractionResult) -> u32 {
    result.code as u32
}

#[no_mangle]
pub extern "C" fn runtime_contract_ptr() -> *const u8 {
    PLAYER_CONTRACT.as_ptr()
}

#[no_mangle]
pub extern "C" fn runtime_contract_len() -> usize {
    PLAYER_CONTRACT.len()
}

#[no_mangle]
pub extern "C" fn runtime_schemas_ptr() -> *const u8 {
    ACTION_SCHEMAS_JSON.as_ptr()
}

#[no_mangle]
pub extern "C" fn runtime_schemas_len() -> usize {
    ACTION_SCHEMAS_JSON.len()
}

#[no_mangle]
pub extern "C" fn runtime_animation_graphs_ptr() -> *const u8 {
    ANIMATION_GRAPHS_JSON.as_ptr()
}

#[no_mangle]
pub extern "C" fn runtime_animation_graphs_len() -> usize {
    ANIMATION_GRAPHS_JSON.len()
}

#[no_mangle]
pub extern "C" fn runtime_behavior_profile_ptr() -> *const u8 {
    BEHAVIOR_PROFILE_JSON.as_ptr()
}

#[no_mangle]
pub extern "C" fn runtime_behavior_profile_len() -> usize {
    BEHAVIOR_PROFILE_JSON.len()
}

#[no_mangle]
pub extern "C" fn runtime_character_interactions_ptr() -> *const u8 {
    CHARACTER_INTERACTIONS_JSON.as_ptr()
}

#[no_mangle]
pub extern "C" fn runtime_character_interactions_len() -> usize {
    CHARACTER_INTERACTIONS_JSON.len()
}

#[no_mangle]
pub extern "C" fn runtime_reset() {
    runtime().reset();
}

#[no_mangle]
pub extern "C" fn runtime_set_input(action: u32, active: u32) -> u32 {
    let Ok(action) = ActionId::try_from(action) else {
        return ResultCode::ActionNotFound as u32;
    };
    result_code(runtime().set_input(action, active != 0))
}

#[no_mangle]
pub extern "C" fn runtime_act(action: u32, value: f32) -> u32 {
    let Ok(action) = ActionId::try_from(action) else {
        return ResultCode::ActionNotFound as u32;
    };
    result_code(runtime().act(RuntimeAction { id: action, value }))
}

#[no_mangle]
pub extern "C" fn runtime_interact(
    action: u32,
    target_x: f32,
    target_y: f32,
    target_radius: f32,
) -> u32 {
    let Ok(action) = InteractionId::try_from(action) else {
        return ResultCode::InteractionNotFound as u32;
    };
    let mut controller = runtime();
    controller.set_target(Vec2::new(target_x, target_y), target_radius);
    result_code(controller.interact_with_target(action))
}

#[no_mangle]
pub extern "C" fn runtime_set_session_role(role: u32) -> u32 {
    let Ok(role) = SessionRole::try_from(role) else {
        return ResultCode::ActionUnavailable as u32;
    };
    runtime().set_session_role(role);
    ResultCode::Success as u32
}

#[no_mangle]
pub extern "C" fn runtime_session_role() -> u32 {
    runtime().session_role as u32
}

#[no_mangle]
pub extern "C" fn runtime_receive_character_interaction(
    interaction: u32,
    source_registered: u32,
) -> u32 {
    let Ok(interaction) = InteractionId::try_from(interaction) else {
        return ResultCode::InteractionNotFound as u32;
    };
    result_code(runtime().receive_character_interaction(interaction, source_registered != 0))
}

#[no_mangle]
pub extern "C" fn runtime_reaction_clear(interaction: u32) -> u32 {
    let Ok(interaction) = InteractionId::try_from(interaction) else {
        return ResultCode::InteractionNotFound as u32;
    };
    result_code(runtime().clear_reaction(interaction))
}

#[no_mangle]
pub extern "C" fn runtime_reaction_append(
    interaction: u32,
    animation: u32,
    duration_ms: f32,
) -> u32 {
    let Ok(interaction) = InteractionId::try_from(interaction) else {
        return ResultCode::InteractionNotFound as u32;
    };
    let Ok(animation) = AnimationId::try_from(animation) else {
        return ResultCode::ActionNotFound as u32;
    };
    result_code(runtime().append_reaction(interaction, animation, duration_ms))
}

#[no_mangle]
pub extern "C" fn runtime_reaction_reset_defaults() {
    runtime().reset_reactions();
}

#[no_mangle]
pub extern "C" fn runtime_reaction_chain_len(interaction: u32) -> u32 {
    let Ok(interaction) = InteractionId::try_from(interaction) else {
        return 0;
    };
    runtime().reaction_chain_len(interaction) as u32
}

#[no_mangle]
pub extern "C" fn runtime_reaction_chain_animation(interaction: u32, index: u32) -> u32 {
    let Ok(interaction) = InteractionId::try_from(interaction) else {
        return u32::MAX;
    };
    runtime()
        .reaction_chain_step(interaction, index as usize)
        .map(|step| step.animation as u32)
        .unwrap_or(u32::MAX)
}

#[no_mangle]
pub extern "C" fn runtime_active_reaction() -> u32 {
    runtime()
        .active_reaction
        .map(InteractionId::code)
        .unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn runtime_object_clear() {
    object_runtime().clear_interactions();
}

#[no_mangle]
pub extern "C" fn runtime_object_register(interaction: u32, tier: u32, minimum_level: u32) -> u32 {
    let Ok(interaction) = InteractionId::try_from(interaction) else {
        return ResultCode::InteractionNotFound as u32;
    };
    result_code(object_runtime().register_interaction(interaction, tier, minimum_level))
}

#[no_mangle]
pub extern "C" fn runtime_object_invoke(interaction: u32, actor_level: u32) -> u32 {
    let Ok(interaction) = InteractionId::try_from(interaction) else {
        return ResultCode::InteractionNotFound as u32;
    };
    result_code(object_runtime().interact(contract::InteractionRequest {
        action: interaction,
        actor_position: Vec2::new(0.0, 0.0),
        actor_level,
    }))
}

#[no_mangle]
pub extern "C" fn runtime_object_interaction_count() -> u32 {
    object_runtime().definitions().len() as u32
}

#[no_mangle]
pub extern "C" fn runtime_active_reaction_step() -> u32 {
    runtime().active_reaction_step as u32
}

#[no_mangle]
pub extern "C" fn runtime_position_state() -> u32 {
    runtime().position_state as u32
}

#[no_mangle]
pub extern "C" fn runtime_active_transition() -> u32 {
    runtime().active_transition as u32
}

#[no_mangle]
pub extern "C" fn runtime_update(delta_ms: f32) {
    runtime().update(delta_ms);
}

#[no_mangle]
pub extern "C" fn runtime_set_config(key: u32, value: f32) -> f32 {
    let Ok(key) = ConfigKey::try_from(key) else {
        return f32::NAN;
    };
    runtime().set_config(key, value)
}

#[no_mangle]
pub extern "C" fn runtime_get_config(key: u32) -> f32 {
    let Ok(key) = ConfigKey::try_from(key) else {
        return f32::NAN;
    };
    runtime().config_value(key)
}

#[no_mangle]
pub extern "C" fn runtime_play_animation(animation: u32, duration_ms: f32, looped: u32) -> u32 {
    let Ok(animation) = AnimationId::try_from(animation) else {
        return ResultCode::ActionNotFound as u32;
    };
    runtime().play_animation(animation, duration_ms, looped != 0);
    ResultCode::Success as u32
}

#[no_mangle]
pub extern "C" fn runtime_play_transition(transition: u32) -> u32 {
    let Ok(transition) = TransitionState::try_from(transition) else {
        return ResultCode::ActionNotFound as u32;
    };
    result_code(runtime().play_transition(transition))
}

#[no_mangle]
pub extern "C" fn runtime_behavior_reset() {
    runtime().reset_behavior_registry();
}

#[no_mangle]
pub extern "C" fn runtime_behavior_set_initial_position(position: u32) -> u32 {
    let Ok(position) = PositionState::try_from(position) else {
        return ResultCode::ActionUnavailable as u32;
    };
    result_code(runtime().set_initial_position(position))
}

#[no_mangle]
pub extern "C" fn runtime_behavior_set_transition(
    transition: u32,
    from_position: u32,
    to_position: u32,
    segment_count: u32,
    segment_0: u32,
    segment_1: u32,
    segment_2: u32,
    segment_3: u32,
) -> u32 {
    let Ok(transition) = TransitionState::try_from(transition) else {
        return ResultCode::ActionNotFound as u32;
    };
    let Ok(from_position) = PositionState::try_from(from_position) else {
        return ResultCode::ActionUnavailable as u32;
    };
    let Ok(to_position) = PositionState::try_from(to_position) else {
        return ResultCode::ActionUnavailable as u32;
    };
    if !(1..=4).contains(&segment_count) {
        return ResultCode::ActionUnavailable as u32;
    }
    let raw_segments = [segment_0, segment_1, segment_2, segment_3];
    let mut segments = Vec::with_capacity(segment_count as usize);
    for raw in raw_segments.into_iter().take(segment_count as usize) {
        let Ok(animation) = AnimationId::try_from(raw) else {
            return ResultCode::ActionNotFound as u32;
        };
        segments.push(animation);
    }
    result_code(runtime().configure_transition(transition, from_position, to_position, &segments))
}

#[no_mangle]
pub extern "C" fn runtime_set_target(x: f32, y: f32, radius: f32) {
    runtime().set_target(Vec2::new(x, y), radius);
}

#[no_mangle]
pub extern "C" fn runtime_set_state(x: f32, y: f32, facing: u32) {
    let facing = match facing {
        1 => contract::Facing::Right,
        2 => contract::Facing::Down,
        3 => contract::Facing::Left,
        _ => contract::Facing::Up,
    };
    runtime().player.set_state(contract::PlayerPose {
        position: Vec2::new(x, y),
        facing,
    });
}

#[no_mangle]
pub extern "C" fn runtime_x() -> f32 {
    runtime().player.pose().position.x
}

#[no_mangle]
pub extern "C" fn runtime_y() -> f32 {
    runtime().player.pose().position.y
}

#[no_mangle]
pub extern "C" fn runtime_elevation() -> f32 {
    runtime().player.elevation
}

#[no_mangle]
pub extern "C" fn runtime_vertical_velocity() -> f32 {
    runtime().player.vertical_velocity
}

#[no_mangle]
pub extern "C" fn runtime_grounded() -> u32 {
    runtime().player.grounded as u32
}

#[no_mangle]
pub extern "C" fn runtime_sprinting() -> u32 {
    runtime().player.sprinting() as u32
}

#[no_mangle]
pub extern "C" fn runtime_hud_visible() -> u32 {
    runtime().player.hud_visible as u32
}

#[no_mangle]
pub extern "C" fn runtime_facing() -> u32 {
    runtime().player.pose().facing as u32
}

#[no_mangle]
pub extern "C" fn runtime_motion() -> u32 {
    runtime().motion as u32
}

#[no_mangle]
pub extern "C" fn runtime_animation() -> u32 {
    runtime().animation as u32
}

#[no_mangle]
pub extern "C" fn runtime_near_target() -> u32 {
    runtime().is_near_target() as u32
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::behavior::{BehaviorRegistry, PositionState, TransitionState};
    use crate::contract::{
        Facing, InteractionData, InteractionId, PlayerPose, ResultCode, SessionRole, Vec2,
    };
    use crate::controller::{DEFAULT_BOUNDS, DEFAULT_POSE};

    #[test]
    fn player_act_accepts_one_action_value_and_moves_on_two_axes() {
        let mut player = Player::new(
            PlayerPose {
                position: Vec2::new(0.0, 0.0),
                facing: Facing::Down,
            },
            DEFAULT_BOUNDS,
        );
        assert!(
            player
                .act(RuntimeAction {
                    id: ActionId::StrafeRight,
                    value: 1.5,
                })
                .success
        );
        assert_eq!(player.pose().position, Vec2::new(1.5, 0.0));
    }

    #[test]
    fn player_interact_accepts_one_data_object_and_checks_2d_distance() {
        let player = Player::new(DEFAULT_POSE, DEFAULT_BOUNDS);
        let target = DemoInteractable {
            id: "nearby",
            position: DEFAULT_POSE.position,
            radius: 1.0,
        };
        let result = player.interact(InteractionData {
            action: InteractionId::Inspect,
            target: &target,
        });
        assert!(result.success);
    }

    #[test]
    fn configurable_object_interactions_enforce_runtime_levels() {
        let mut object = InteractableObject::new("cushion", Vec2::new(0.0, 0.0), 1.0);
        let interaction = InteractionId(1000);
        assert!(object.register_interaction(interaction, 2, 4).success);
        assert_eq!(object.get_interactions(), &[interaction]);
        assert_eq!(
            object
                .interact(contract::InteractionRequest {
                    action: interaction,
                    actor_position: Vec2::new(0.0, 0.0),
                    actor_level: 3,
                })
                .code,
            ResultCode::InteractionLocked
        );
        assert!(
            object
                .interact(contract::InteractionRequest {
                    action: interaction,
                    actor_position: Vec2::new(0.0, 0.0),
                    actor_level: 4,
                })
                .success
        );
    }

    #[test]
    fn controller_movement_and_jump_remain_inside_the_2d_runtime() {
        let mut controller = BitmapGameplayController::new();
        let start = controller.player.pose().position;
        controller.set_input(ActionId::StrafeRight, true);
        controller.update(50.0);
        assert!(controller.player.pose().position.x > start.x);
        assert_eq!(controller.animation, AnimationId::WalkRight);

        let result = controller.act(RuntimeAction {
            id: ActionId::Jump,
            value: controller.config.jump_velocity,
        });
        assert!(result.success);
        controller.update(50.0);
        assert!(controller.player.elevation > 0.0);
        assert_eq!(controller.player.pose().position.y, start.y);
        assert_eq!(controller.animation, AnimationId::JumpRight);
    }

    #[test]
    fn airborne_and_sprint_clips_preserve_horizontal_facing() {
        let mut controller = BitmapGameplayController::new();
        controller.set_input(ActionId::StrafeRight, true);
        controller.player.act(RuntimeAction {
            id: ActionId::Sprint,
            value: 1.0,
        });
        controller.update(50.0);
        assert_eq!(controller.animation, AnimationId::RunRight);

        controller.act(RuntimeAction {
            id: ActionId::Jump,
            value: controller.config.jump_velocity,
        });
        controller.update(50.0);
        assert_eq!(controller.animation, AnimationId::JumpRight);

        for _ in 0..30 {
            controller.update(50.0);
            if controller.motion == crate::contract::MotionState::Falling {
                break;
            }
        }
        assert_eq!(controller.animation, AnimationId::FallRight);
    }

    #[test]
    fn crouch_graph_holds_seated_and_returns_through_stand_up() {
        let mut controller = BitmapGameplayController::new();
        assert!(
            controller
                .act(RuntimeAction {
                    id: ActionId::Crouch,
                    value: 0.0,
                })
                .success
        );
        for _ in 0..18 {
            controller.update(50.0);
        }
        assert_eq!(controller.motion, crate::contract::MotionState::Seated);
        assert_eq!(controller.animation, AnimationId::SitDown);
        assert_eq!(controller.position_state, PositionState::Seated);
        assert_eq!(controller.active_transition, TransitionState::None);

        controller.act(RuntimeAction {
            id: ActionId::Crouch,
            value: 0.0,
        });
        assert_eq!(controller.animation, AnimationId::StandUp);
        assert_eq!(controller.position_state, PositionState::Seated);

        for _ in 0..18 {
            controller.update(50.0);
        }
        assert_eq!(controller.position_state, PositionState::Standing);
        assert_eq!(controller.active_transition, TransitionState::Idle);
    }

    #[test]
    fn embedded_behavior_profile_is_the_position_terminal_contract() {
        assert!(behavior::BEHAVIOR_PROFILE_JSON.contains("behavior-profile@0.1.0"));
        assert!(behavior::BEHAVIOR_PROFILE_JSON.contains("\"initialPosition\": \"standing\""));
        assert!(behavior::BEHAVIOR_PROFILE_JSON.contains("\"id\": \"seated\""));
        assert!(behavior::BEHAVIOR_PROFILE_JSON.contains("\"mode\": \"composite\""));
    }

    #[test]
    fn compiled_transition_controls_animation_and_commits_its_terminal_position() {
        let mut controller = BitmapGameplayController::new();
        assert!(
            controller
                .configure_transition(
                    TransitionState::SitDown,
                    PositionState::Standing,
                    PositionState::Seated,
                    &[AnimationId::Happy],
                )
                .success
        );

        assert!(
            controller
                .act(RuntimeAction {
                    id: ActionId::Crouch,
                    value: 0.0,
                })
                .success
        );
        assert_eq!(controller.animation, AnimationId::Happy);
        assert_eq!(controller.position_state, PositionState::Standing);

        for _ in 0..16 {
            controller.update(50.0);
        }
        assert_eq!(controller.position_state, PositionState::Seated);
    }

    #[test]
    fn behavior_registry_rejects_empty_transition_edges() {
        let mut registry = BehaviorRegistry::default();
        assert!(!registry.configure(
            TransitionState::Look,
            PositionState::Standing,
            PositionState::Standing,
            &[],
        ));
    }

    #[test]
    fn cleared_behavior_registry_requires_the_user_to_add_edges() {
        let mut registry = BehaviorRegistry::default();
        registry.clear();
        assert!(!registry.can_enter(TransitionState::Happy, PositionState::Standing));
        assert!(registry.configure(
            TransitionState::Idle,
            PositionState::Standing,
            PositionState::Standing,
            &[AnimationId::IdleBreathing],
        ));
        assert!(registry.can_enter(TransitionState::Idle, PositionState::Standing));
        assert!(!registry.can_enter(TransitionState::Happy, PositionState::Standing));
    }

    #[test]
    fn visitor_interactions_execute_default_reaction_chains_in_order() {
        let mut controller = BitmapGameplayController::new();
        controller.set_session_role(SessionRole::Visitor);

        let result = controller.receive_character_interaction(InteractionId::CharacterClick, false);
        assert!(result.success);
        assert_eq!(controller.animation, AnimationId::BlinkLookAround);
        assert_eq!(controller.active_reaction_step, 1);

        controller.update(2440.0);
        assert_eq!(controller.animation, AnimationId::Happy);
        assert_eq!(controller.active_reaction_step, 2);

        controller.update(760.0);
        assert_eq!(controller.active_reaction, None);
    }

    #[test]
    fn registered_drop_requires_a_registered_source() {
        let mut controller = BitmapGameplayController::new();
        controller.set_session_role(SessionRole::Visitor);

        let rejected =
            controller.receive_character_interaction(InteractionId::CharacterDropRegistered, false);
        assert_eq!(rejected.code, ResultCode::SourceNotRegistered);

        let accepted =
            controller.receive_character_interaction(InteractionId::CharacterDropRegistered, true);
        assert!(accepted.success);
        assert_eq!(controller.animation, AnimationId::Startled);
    }

    #[test]
    fn reaction_registry_can_replace_a_default_chain() {
        let mut controller = BitmapGameplayController::new();
        assert!(
            controller
                .clear_reaction(InteractionId::CharacterClick)
                .success
        );
        assert!(
            controller
                .append_reaction(InteractionId::CharacterClick, AnimationId::Annoyed, 760.0,)
                .success
        );
        controller.set_session_role(SessionRole::Visitor);
        assert!(
            controller
                .receive_character_interaction(InteractionId::CharacterClick, false)
                .success
        );
        assert_eq!(controller.animation, AnimationId::Annoyed);
        assert_eq!(
            controller.reaction_chain_len(InteractionId::CharacterClick),
            1
        );
    }
}
