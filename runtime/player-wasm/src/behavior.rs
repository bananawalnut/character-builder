use crate::contract::AnimationId;

/// Canonical, independently rooted editor/runtime contract. The browser verifies
/// the same bytes before compiling their stable string ids to session-local WASM
/// handles.
pub const BEHAVIOR_PROFILE_JSON: &str =
    include_str!("../../../profiles/starlight-cat/default.behavior.json");

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PositionState {
    Standing = 1,
    Seated = 2,
}

impl TryFrom<u32> for PositionState {
    type Error = ();

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        match value {
            1 => Ok(Self::Standing),
            2 => Ok(Self::Seated),
            _ => Err(()),
        }
    }
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TransitionState {
    None = 0,
    Idle = 1,
    Look = 2,
    SitDown = 3,
    StandUp = 4,
    WalkLeft = 5,
    WalkRight = 6,
    WalkForward = 7,
    RunLeft = 8,
    RunRight = 9,
    JumpLeft = 10,
    JumpRight = 11,
    TurnAround = 12,
    TailSwish = 13,
    Grooming = 14,
    Happy = 15,
    Startled = 16,
    Annoyed = 17,
}

impl TryFrom<u32> for TransitionState {
    type Error = ();

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        match value {
            1 => Ok(Self::Idle),
            2 => Ok(Self::Look),
            3 => Ok(Self::SitDown),
            4 => Ok(Self::StandUp),
            5 => Ok(Self::WalkLeft),
            6 => Ok(Self::WalkRight),
            7 => Ok(Self::WalkForward),
            8 => Ok(Self::RunLeft),
            9 => Ok(Self::RunRight),
            10 => Ok(Self::JumpLeft),
            11 => Ok(Self::JumpRight),
            12 => Ok(Self::TurnAround),
            13 => Ok(Self::TailSwish),
            14 => Ok(Self::Grooming),
            15 => Ok(Self::Happy),
            16 => Ok(Self::Startled),
            17 => Ok(Self::Annoyed),
            _ => Err(()),
        }
    }
}

impl TransitionState {
    pub const fn for_animation(animation: AnimationId) -> Self {
        match animation {
            AnimationId::IdleBreathing => Self::Idle,
            AnimationId::BlinkLookAround => Self::Look,
            AnimationId::SitDown => Self::SitDown,
            AnimationId::StandUp => Self::StandUp,
            AnimationId::WalkLeft => Self::WalkLeft,
            AnimationId::WalkRight => Self::WalkRight,
            AnimationId::WalkForward => Self::WalkForward,
            AnimationId::Run => Self::RunLeft,
            AnimationId::RunRight => Self::RunRight,
            AnimationId::Jump | AnimationId::Fall | AnimationId::Land => Self::JumpLeft,
            AnimationId::JumpRight | AnimationId::FallRight | AnimationId::LandRight => {
                Self::JumpRight
            }
            AnimationId::TurnAround => Self::TurnAround,
            AnimationId::TailSwish => Self::TailSwish,
            AnimationId::Grooming => Self::Grooming,
            AnimationId::Happy => Self::Happy,
            AnimationId::Startled => Self::Startled,
            AnimationId::Annoyed => Self::Annoyed,
        }
    }
}

const MAX_TRANSITION_SEGMENTS: usize = 4;
const TRANSITION_SLOT_COUNT: usize = 18;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TransitionDefinition {
    pub from: PositionState,
    pub to: PositionState,
    pub segments: [AnimationId; MAX_TRANSITION_SEGMENTS],
    pub segment_count: usize,
}

impl TransitionDefinition {
    const fn new(
        from: PositionState,
        to: PositionState,
        segments: [AnimationId; MAX_TRANSITION_SEGMENTS],
        segment_count: usize,
    ) -> Self {
        Self {
            from,
            to,
            segments,
            segment_count,
        }
    }

    pub fn segment(&self, index: usize) -> AnimationId {
        self.segments[index.min(self.segment_count.saturating_sub(1))]
    }
}

#[derive(Clone)]
pub struct BehaviorRegistry {
    transitions: [TransitionDefinition; TRANSITION_SLOT_COUNT],
    enabled: [bool; TRANSITION_SLOT_COUNT],
}

impl Default for BehaviorRegistry {
    fn default() -> Self {
        use AnimationId::*;
        use PositionState::*;
        const EMPTY: [AnimationId; MAX_TRANSITION_SEGMENTS] = [IdleBreathing; 4];
        let mut transitions = [TransitionDefinition::new(Standing, Standing, EMPTY, 1); 18];
        transitions[TransitionState::Idle as usize] =
            TransitionDefinition::new(Standing, Standing, [IdleBreathing; 4], 1);
        transitions[TransitionState::Look as usize] =
            TransitionDefinition::new(Standing, Standing, [BlinkLookAround; 4], 1);
        transitions[TransitionState::SitDown as usize] =
            TransitionDefinition::new(Standing, Seated, [AnimationId::SitDown; 4], 1);
        transitions[TransitionState::StandUp as usize] =
            TransitionDefinition::new(Seated, Standing, [AnimationId::StandUp; 4], 1);
        transitions[TransitionState::WalkLeft as usize] =
            TransitionDefinition::new(Standing, Standing, [WalkLeft; 4], 1);
        transitions[TransitionState::WalkRight as usize] =
            TransitionDefinition::new(Standing, Standing, [WalkRight; 4], 1);
        transitions[TransitionState::WalkForward as usize] =
            TransitionDefinition::new(Standing, Standing, [WalkForward; 4], 1);
        transitions[TransitionState::RunLeft as usize] =
            TransitionDefinition::new(Standing, Standing, [Run; 4], 1);
        transitions[TransitionState::RunRight as usize] =
            TransitionDefinition::new(Standing, Standing, [RunRight; 4], 1);
        transitions[TransitionState::JumpLeft as usize] =
            TransitionDefinition::new(Standing, Standing, [Jump, Fall, Land, IdleBreathing], 3);
        transitions[TransitionState::JumpRight as usize] = TransitionDefinition::new(
            Standing,
            Standing,
            [JumpRight, FallRight, LandRight, IdleBreathing],
            3,
        );
        transitions[TransitionState::TurnAround as usize] =
            TransitionDefinition::new(Standing, Standing, [TurnAround; 4], 1);
        transitions[TransitionState::TailSwish as usize] =
            TransitionDefinition::new(Standing, Standing, [TailSwish; 4], 1);
        transitions[TransitionState::Grooming as usize] =
            TransitionDefinition::new(Standing, Standing, [Grooming; 4], 1);
        transitions[TransitionState::Happy as usize] =
            TransitionDefinition::new(Standing, Standing, [Happy; 4], 1);
        transitions[TransitionState::Startled as usize] =
            TransitionDefinition::new(Standing, Standing, [Startled; 4], 1);
        transitions[TransitionState::Annoyed as usize] =
            TransitionDefinition::new(Standing, Standing, [Annoyed; 4], 1);
        Self {
            transitions,
            enabled: [true; TRANSITION_SLOT_COUNT],
        }
    }
}

impl BehaviorRegistry {
    pub fn definition(&self, transition: TransitionState) -> TransitionDefinition {
        self.transitions[transition as usize]
    }

    pub fn can_enter(&self, transition: TransitionState, position: PositionState) -> bool {
        self.enabled[transition as usize] && self.definition(transition).from == position
    }

    pub fn is_enabled(&self, transition: TransitionState) -> bool {
        self.enabled[transition as usize]
    }

    pub fn clear(&mut self) {
        self.enabled = [false; TRANSITION_SLOT_COUNT];
    }

    pub fn configure(
        &mut self,
        transition: TransitionState,
        from: PositionState,
        to: PositionState,
        segments: &[AnimationId],
    ) -> bool {
        if segments.is_empty() || segments.len() > MAX_TRANSITION_SEGMENTS {
            return false;
        }
        let mut compiled = [segments[0]; MAX_TRANSITION_SEGMENTS];
        compiled[..segments.len()].copy_from_slice(segments);
        self.transitions[transition as usize] =
            TransitionDefinition::new(from, to, compiled, segments.len());
        self.enabled[transition as usize] = true;
        true
    }
}

pub const fn animation_duration_ms(animation: AnimationId) -> f32 {
    match animation {
        AnimationId::IdleBreathing => 2400.0,
        AnimationId::WalkLeft | AnimationId::WalkForward | AnimationId::WalkRight => 800.0,
        AnimationId::Run | AnimationId::RunRight => 540.0,
        AnimationId::Jump | AnimationId::JumpRight => 600.0,
        AnimationId::Fall | AnimationId::FallRight => 520.0,
        AnimationId::Land | AnimationId::LandRight => 640.0,
        AnimationId::Happy | AnimationId::Startled | AnimationId::Annoyed => 760.0,
        AnimationId::TailSwish => 1080.0,
        AnimationId::Grooming => 1940.0,
        AnimationId::SitDown | AnimationId::StandUp => 840.0,
        AnimationId::BlinkLookAround => 2440.0,
        AnimationId::TurnAround => 900.0,
    }
}
