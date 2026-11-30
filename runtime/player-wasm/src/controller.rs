use crate::behavior::{animation_duration_ms, BehaviorRegistry, PositionState, TransitionState};
use crate::contract::{
    ActionId, AnimationId, Facing, IInteractable, InteractionData, InteractionId,
    InteractionRequest, InteractionResult, MotionState, PlayerAction, PlayerPose, ResultCode,
    SessionRole, Vec2,
};
use crate::player::{Bounds2D, PhysicsPhase, Player};
use crate::reaction::{ReactionRegistry, ReactionStep};
use std::collections::VecDeque;

pub const DEFAULT_BOUNDS: Bounds2D = Bounds2D {
    min_x: -5.5,
    max_x: 5.5,
    min_y: -3.2,
    max_y: 3.2,
};

pub const DEFAULT_POSE: PlayerPose = PlayerPose {
    position: Vec2 { x: -2.5, y: 1.5 },
    facing: Facing::Down,
};

#[repr(u32)]
pub enum ConfigKey {
    MoveSpeed = 1,
    SprintMultiplier = 2,
    JumpVelocity = 3,
    Gravity = 4,
    CharacterScale = 5,
}

impl TryFrom<u32> for ConfigKey {
    type Error = ();

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        match value {
            1 => Ok(Self::MoveSpeed),
            2 => Ok(Self::SprintMultiplier),
            3 => Ok(Self::JumpVelocity),
            4 => Ok(Self::Gravity),
            5 => Ok(Self::CharacterScale),
            _ => Err(()),
        }
    }
}

#[derive(Clone, Copy)]
pub struct GameplayConfig {
    pub move_speed: f32,
    pub sprint_multiplier: f32,
    pub jump_velocity: f32,
    pub gravity: f32,
    pub character_scale: f32,
}

impl Default for GameplayConfig {
    fn default() -> Self {
        Self {
            move_speed: 2.8,
            sprint_multiplier: 1.85,
            jump_velocity: 5.2,
            gravity: 12.0,
            character_scale: 1.0,
        }
    }
}

pub struct DemoInteractable {
    pub id: &'static str,
    pub position: Vec2,
    pub radius: f32,
}

impl IInteractable for DemoInteractable {
    fn id(&self) -> &str {
        self.id
    }

    fn position(&self) -> Vec2 {
        self.position
    }

    fn radius(&self) -> f32 {
        self.radius
    }

    fn get_interactions(&self) -> &[InteractionId] {
        &[InteractionId::Inspect]
    }

    fn interact(&self, request: InteractionRequest) -> InteractionResult {
        let _ = request.actor_position;
        if request.action == InteractionId::Inspect {
            InteractionResult::success()
        } else {
            InteractionResult::failure(ResultCode::InteractionNotFound)
        }
    }
}

pub struct BitmapGameplayController {
    pub player: Player,
    pub target: DemoInteractable,
    pub config: GameplayConfig,
    input_mask: u32,
    pub motion: MotionState,
    pub animation: AnimationId,
    pub session_role: SessionRole,
    pub active_reaction: Option<InteractionId>,
    pub active_reaction_step: usize,
    pub position_state: PositionState,
    pub active_transition: TransitionState,
    initial_position: PositionState,
    behavior_registry: BehaviorRegistry,
    reaction_registry: ReactionRegistry,
    reaction_queue: VecDeque<ReactionStep>,
    manual_animation_remaining_ms: f32,
    manual_animation_looped: bool,
    landing_remaining_ms: f32,
    airborne_right: bool,
    last_horizontal_facing: Facing,
    seated: bool,
}

impl BitmapGameplayController {
    pub fn new() -> Self {
        Self {
            player: Player::new(DEFAULT_POSE, DEFAULT_BOUNDS),
            target: DemoInteractable {
                id: "signal-orb",
                position: Vec2 { x: 3.2, y: -1.2 },
                radius: 1.25,
            },
            config: GameplayConfig::default(),
            input_mask: 0,
            motion: MotionState::Idle,
            animation: AnimationId::IdleBreathing,
            session_role: SessionRole::Controller,
            active_reaction: None,
            active_reaction_step: 0,
            position_state: PositionState::Standing,
            active_transition: TransitionState::Idle,
            initial_position: PositionState::Standing,
            behavior_registry: BehaviorRegistry::default(),
            reaction_registry: ReactionRegistry::default(),
            reaction_queue: VecDeque::new(),
            manual_animation_remaining_ms: 0.0,
            manual_animation_looped: false,
            landing_remaining_ms: 0.0,
            airborne_right: true,
            last_horizontal_facing: Facing::Right,
            seated: false,
        }
    }

    pub fn reset(&mut self) {
        let config = self.config;
        let target_position = self.target.position;
        let target_radius = self.target.radius;
        let session_role = self.session_role;
        let reaction_registry = self.reaction_registry.clone();
        let behavior_registry = self.behavior_registry.clone();
        let initial_position = self.initial_position;
        *self = Self::new();
        self.config = config;
        self.target.position = target_position;
        self.target.radius = target_radius;
        self.session_role = session_role;
        self.reaction_registry = reaction_registry;
        self.behavior_registry = behavior_registry;
        self.set_initial_position(initial_position);
    }

    pub fn set_session_role(&mut self, role: SessionRole) {
        self.input_mask = 0;
        self.player
            .entity
            .set_trait(crate::entity::TRAIT_SPRINTING, false);
        self.session_role = role;
    }

    pub fn set_input(&mut self, action: ActionId, active: bool) -> InteractionResult {
        if self.session_role != SessionRole::Controller {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }
        if !matches!(
            action,
            ActionId::MoveForward
                | ActionId::MoveBackward
                | ActionId::StrafeLeft
                | ActionId::StrafeRight
        ) {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }
        if active {
            self.input_mask |= action.bit();
            self.cancel_reaction();
            if self.seated || self.animation == AnimationId::SitDown {
                if !self.begin_transition(TransitionState::StandUp, false) {
                    return InteractionResult::failure(ResultCode::ActionUnavailable);
                }
            } else {
                self.manual_animation_remaining_ms = 0.0;
                self.manual_animation_looped = false;
            }
        } else {
            self.input_mask &= !action.bit();
        }
        InteractionResult::success()
    }

    pub fn act(&mut self, action: PlayerAction) -> InteractionResult {
        if self.session_role != SessionRole::Controller {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }
        let id = action.id;
        let requested_transition = match id {
            ActionId::Jump => Some(
                if matches!(self.player.pose().facing, Facing::Right)
                    || matches!(self.player.pose().facing, Facing::Up | Facing::Down)
                        && self.last_horizontal_facing == Facing::Right
                {
                    TransitionState::JumpRight
                } else {
                    TransitionState::JumpLeft
                },
            ),
            ActionId::Crouch => Some(if self.position_state == PositionState::Seated {
                TransitionState::StandUp
            } else {
                TransitionState::SitDown
            }),
            _ => None,
        };
        if requested_transition.is_some_and(|transition| {
            !self
                .behavior_registry
                .can_enter(transition, self.position_state)
        }) {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }
        self.cancel_reaction();
        let result = self.player.act(action);
        if result.success {
            match id {
                ActionId::Jump => {
                    self.airborne_right = match self.player.pose().facing {
                        Facing::Right => true,
                        Facing::Left => false,
                        Facing::Up | Facing::Down => self.last_horizontal_facing == Facing::Right,
                    };
                    self.motion = MotionState::Jumping;
                    self.active_transition =
                        requested_transition.unwrap_or(TransitionState::JumpRight);
                    self.animation = self
                        .behavior_registry
                        .definition(self.active_transition)
                        .segment(0);
                    self.manual_animation_remaining_ms = 0.0;
                }
                ActionId::Crouch => {
                    self.begin_transition(
                        requested_transition.unwrap_or(TransitionState::SitDown),
                        false,
                    );
                }
                _ => {}
            }
        }
        result
    }

    pub fn interact(&self, data: InteractionData<'_>) -> InteractionResult {
        self.player.interact(data)
    }

    pub fn interact_with_target(&self, action: InteractionId) -> InteractionResult {
        if self.session_role != SessionRole::Controller {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }
        self.interact(InteractionData {
            action,
            target: &self.target,
        })
    }

    pub fn receive_character_interaction(
        &mut self,
        interaction: InteractionId,
        source_registered: bool,
    ) -> InteractionResult {
        if self.session_role != SessionRole::Visitor || !interaction.is_character_interaction() {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }
        if self.position_state != PositionState::Standing {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }
        if interaction == InteractionId::CharacterDropRegistered && !source_registered {
            return InteractionResult::failure(ResultCode::SourceNotRegistered);
        }

        let accepted = IInteractable::interact(
            &self.player,
            InteractionRequest {
                action: interaction,
                actor_position: self.player.pose().position,
                actor_level: 0,
            },
        );
        if !accepted.success {
            return accepted;
        }

        let Some(queue) = self.reaction_registry.queue(interaction) else {
            return InteractionResult::failure(ResultCode::ReactionUnavailable);
        };
        self.input_mask = 0;
        self.reaction_queue = queue;
        self.active_reaction = Some(interaction);
        self.active_reaction_step = 0;
        self.advance_reaction();
        InteractionResult::success()
    }

    pub fn clear_reaction(&mut self, interaction: InteractionId) -> InteractionResult {
        self.cancel_reaction();
        self.reaction_registry.clear(interaction)
    }

    pub fn append_reaction(
        &mut self,
        interaction: InteractionId,
        animation: AnimationId,
        duration_ms: f32,
    ) -> InteractionResult {
        self.reaction_registry
            .append(interaction, animation, duration_ms)
    }

    pub fn reset_reactions(&mut self) {
        self.cancel_reaction();
        self.reaction_registry = ReactionRegistry::default();
    }

    pub fn reaction_chain_len(&self, interaction: InteractionId) -> usize {
        self.reaction_registry
            .chain(interaction)
            .map(|chain| chain.steps().len())
            .unwrap_or(0)
    }

    pub fn reaction_chain_step(
        &self,
        interaction: InteractionId,
        index: usize,
    ) -> Option<ReactionStep> {
        self.reaction_registry
            .chain(interaction)
            .and_then(|chain| chain.steps().get(index))
            .copied()
    }

    pub fn set_target(&mut self, position: Vec2, radius: f32) {
        self.target.position = position;
        self.target.radius = radius.max(0.0);
    }

    pub fn is_near_target(&self) -> bool {
        self.player.pose().position.distance(self.target.position) <= self.target.radius
    }

    pub fn set_config(&mut self, key: ConfigKey, value: f32) -> f32 {
        match key {
            ConfigKey::MoveSpeed => {
                self.config.move_speed = value.clamp(0.5, 8.0);
                self.config.move_speed
            }
            ConfigKey::SprintMultiplier => {
                self.config.sprint_multiplier = value.clamp(1.0, 3.0);
                self.config.sprint_multiplier
            }
            ConfigKey::JumpVelocity => {
                self.config.jump_velocity = value.clamp(2.0, 10.0);
                self.config.jump_velocity
            }
            ConfigKey::Gravity => {
                self.config.gravity = value.clamp(4.0, 24.0);
                self.config.gravity
            }
            ConfigKey::CharacterScale => {
                self.config.character_scale = value.clamp(0.65, 1.5);
                self.config.character_scale
            }
        }
    }

    pub fn config_value(&self, key: ConfigKey) -> f32 {
        match key {
            ConfigKey::MoveSpeed => self.config.move_speed,
            ConfigKey::SprintMultiplier => self.config.sprint_multiplier,
            ConfigKey::JumpVelocity => self.config.jump_velocity,
            ConfigKey::Gravity => self.config.gravity,
            ConfigKey::CharacterScale => self.config.character_scale,
        }
    }

    pub fn play_animation(&mut self, animation: AnimationId, duration_ms: f32, looped: bool) {
        self.input_mask = 0;
        self.cancel_reaction();
        self.begin_manual_animation(animation, duration_ms, looped);
    }

    pub fn play_transition(&mut self, transition: TransitionState) -> InteractionResult {
        if self.session_role != SessionRole::Controller
            || !self
                .behavior_registry
                .can_enter(transition, self.position_state)
        {
            return InteractionResult::failure(ResultCode::ActionUnavailable);
        }
        self.input_mask = 0;
        self.cancel_reaction();
        self.begin_transition(transition, false);
        InteractionResult::success()
    }

    pub fn configure_transition(
        &mut self,
        transition: TransitionState,
        from: PositionState,
        to: PositionState,
        segments: &[AnimationId],
    ) -> InteractionResult {
        if self
            .behavior_registry
            .configure(transition, from, to, segments)
        {
            InteractionResult::success()
        } else {
            InteractionResult::failure(ResultCode::ActionUnavailable)
        }
    }

    pub fn reset_behavior_registry(&mut self) {
        self.behavior_registry.clear();
    }

    pub fn set_initial_position(&mut self, position: PositionState) -> InteractionResult {
        self.input_mask = 0;
        self.cancel_reaction();
        self.position_state = position;
        self.initial_position = position;
        self.seated = position == PositionState::Seated;
        self.manual_animation_remaining_ms = 0.0;
        self.manual_animation_looped = false;
        self.landing_remaining_ms = 0.0;
        if self.seated {
            self.motion = MotionState::Seated;
            self.animation = AnimationId::SitDown;
            self.active_transition = TransitionState::None;
        } else {
            self.motion = MotionState::Idle;
            self.animation = if self.behavior_registry.is_enabled(TransitionState::Idle) {
                self.behavior_registry
                    .definition(TransitionState::Idle)
                    .segment(0)
            } else {
                AnimationId::IdleBreathing
            };
            self.active_transition = if self.behavior_registry.is_enabled(TransitionState::Idle) {
                TransitionState::Idle
            } else {
                TransitionState::None
            };
        }
        InteractionResult::success()
    }

    fn begin_transition(&mut self, transition: TransitionState, looped: bool) -> bool {
        if !self
            .behavior_registry
            .can_enter(transition, self.position_state)
        {
            return false;
        }
        let animation = self.behavior_registry.definition(transition).segment(0);
        self.begin_manual_animation(animation, animation_duration_ms(animation), looped);
        self.active_transition = transition;
        true
    }

    fn settle_transition(&mut self, transition: TransitionState) {
        let destination = self.behavior_registry.definition(transition).to;
        self.position_state = destination;
        self.seated = destination == PositionState::Seated;
        if self.seated {
            self.motion = MotionState::Seated;
            self.active_transition = TransitionState::None;
        } else {
            self.motion = MotionState::Idle;
            if self.behavior_registry.is_enabled(TransitionState::Idle) {
                self.animation = self
                    .behavior_registry
                    .definition(TransitionState::Idle)
                    .segment(0);
                self.active_transition = TransitionState::Idle;
            } else {
                self.animation = AnimationId::IdleBreathing;
                self.active_transition = TransitionState::None;
            }
        }
    }

    fn begin_manual_animation(&mut self, animation: AnimationId, duration_ms: f32, looped: bool) {
        self.motion = MotionState::Action;
        self.animation = animation;
        self.active_transition = TransitionState::for_animation(animation);
        self.manual_animation_remaining_ms = duration_ms.max(0.0);
        self.manual_animation_looped = looped;
    }

    fn advance_reaction(&mut self) {
        let Some(step) = self.reaction_queue.pop_front() else {
            self.active_reaction = None;
            self.active_reaction_step = 0;
            self.position_state = PositionState::Standing;
            self.active_transition = TransitionState::Idle;
            return;
        };
        self.active_reaction_step += 1;
        self.begin_manual_animation(step.animation, step.duration_ms, false);
    }

    fn cancel_reaction(&mut self) {
        self.reaction_queue.clear();
        self.active_reaction = None;
        self.active_reaction_step = 0;
    }

    pub fn update(&mut self, delta_ms: f32) {
        let dt = (delta_ms / 1000.0).clamp(0.0, 0.05);
        let vertical = (self.has_input(ActionId::MoveForward) as i32
            - self.has_input(ActionId::MoveBackward) as i32) as f32;
        let horizontal = (self.has_input(ActionId::StrafeRight) as i32
            - self.has_input(ActionId::StrafeLeft) as i32) as f32;
        let magnitude = (vertical * vertical + horizontal * horizontal).sqrt();
        let movement_requested = magnitude > 0.0;
        let movement_locked = self.seated
            || (matches!(self.animation, AnimationId::SitDown | AnimationId::StandUp)
                && self.manual_animation_remaining_ms > 0.0);
        let moving = movement_requested && !movement_locked;

        if moving {
            let sprinting = self.player.sprinting();
            let speed = self.config.move_speed
                * if sprinting {
                    self.config.sprint_multiplier
                } else {
                    1.0
                };
            let amount = speed * dt;
            let normalized_vertical = vertical / magnitude;
            let normalized_horizontal = horizontal / magnitude;

            if normalized_vertical > 0.0 {
                self.player.act(PlayerAction {
                    id: ActionId::MoveForward,
                    value: amount * normalized_vertical,
                });
            } else if normalized_vertical < 0.0 {
                self.player.act(PlayerAction {
                    id: ActionId::MoveBackward,
                    value: amount * -normalized_vertical,
                });
            }
            if normalized_horizontal > 0.0 {
                self.player.act(PlayerAction {
                    id: ActionId::StrafeRight,
                    value: amount * normalized_horizontal,
                });
            } else if normalized_horizontal < 0.0 {
                self.player.act(PlayerAction {
                    id: ActionId::StrafeLeft,
                    value: amount * -normalized_horizontal,
                });
            }

            let facing = if normalized_horizontal.abs() >= normalized_vertical.abs() {
                if normalized_horizontal > 0.0 {
                    Facing::Right
                } else {
                    Facing::Left
                }
            } else if normalized_vertical > 0.0 {
                Facing::Up
            } else {
                Facing::Down
            };
            self.player.set_facing(facing);
            if matches!(facing, Facing::Left | Facing::Right) {
                self.last_horizontal_facing = facing;
            }
        }

        match self.player.update_physics(dt, self.config.gravity) {
            PhysicsPhase::Rising => {
                self.motion = MotionState::Jumping;
                self.animation = self
                    .behavior_registry
                    .definition(self.active_transition)
                    .segment(0);
            }
            PhysicsPhase::Falling => {
                self.motion = MotionState::Falling;
                self.animation = self
                    .behavior_registry
                    .definition(self.active_transition)
                    .segment(1);
            }
            PhysicsPhase::Landed => {
                self.motion = MotionState::Landing;
                self.animation = self
                    .behavior_registry
                    .definition(self.active_transition)
                    .segment(2);
                self.landing_remaining_ms = animation_duration_ms(self.animation);
            }
            PhysicsPhase::Grounded => {
                if self.landing_remaining_ms > 0.0 {
                    self.landing_remaining_ms = (self.landing_remaining_ms - delta_ms).max(0.0);
                    if self.landing_remaining_ms == 0.0 {
                        self.settle_transition(self.active_transition);
                    }
                } else if self.manual_animation_looped {
                } else if self.manual_animation_remaining_ms > 0.0 {
                    self.manual_animation_remaining_ms =
                        (self.manual_animation_remaining_ms - delta_ms).max(0.0);
                    if self.manual_animation_remaining_ms == 0.0 {
                        if self.active_reaction.is_some() {
                            self.advance_reaction();
                        } else {
                            self.settle_transition(self.active_transition);
                        }
                    }
                } else if self.seated {
                    self.motion = MotionState::Seated;
                    self.animation = AnimationId::SitDown;
                    self.position_state = PositionState::Seated;
                    self.active_transition = TransitionState::None;
                } else if moving {
                    let transition = match (self.player.sprinting(), self.player.pose().facing) {
                        (true, Facing::Left) => TransitionState::RunLeft,
                        (true, Facing::Right) => TransitionState::RunRight,
                        (_, Facing::Left) => TransitionState::WalkLeft,
                        (_, Facing::Right) => TransitionState::WalkRight,
                        (_, Facing::Up | Facing::Down) => TransitionState::WalkForward,
                    };
                    if !self
                        .behavior_registry
                        .can_enter(transition, self.position_state)
                    {
                        self.input_mask = 0;
                        self.motion = MotionState::Idle;
                        self.animation = AnimationId::IdleBreathing;
                        self.active_transition = if self
                            .behavior_registry
                            .is_enabled(TransitionState::Idle)
                        {
                            TransitionState::Idle
                        } else {
                            TransitionState::None
                        };
                        return;
                    }
                    self.motion = if self.player.sprinting() {
                        MotionState::Running
                    } else {
                        MotionState::Walking
                    };
                    self.animation = if self.player.sprinting() {
                        match self.player.pose().facing {
                            Facing::Left => AnimationId::Run,
                            Facing::Right => AnimationId::RunRight,
                            Facing::Up | Facing::Down => AnimationId::WalkForward,
                        }
                    } else {
                        match self.player.pose().facing {
                            Facing::Left => AnimationId::WalkLeft,
                            Facing::Right => AnimationId::WalkRight,
                            Facing::Up | Facing::Down => AnimationId::WalkForward,
                        }
                    };
                    self.active_transition = transition;
                    self.animation = self
                        .behavior_registry
                        .definition(self.active_transition)
                        .segment(0);
                } else {
                    self.motion = MotionState::Idle;
                    self.animation = AnimationId::IdleBreathing;
                    self.position_state = PositionState::Standing;
                    self.active_transition = TransitionState::Idle;
                }
            }
        }
    }

    fn has_input(&self, action: ActionId) -> bool {
        self.input_mask & action.bit() != 0
    }
}
