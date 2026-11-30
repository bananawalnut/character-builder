pub const PLAYER_CONTRACT: &str = "bitmap-player-2d@0.7.0";

pub const CHARACTER_INTERACTIONS_JSON: &str = r#"{
  "schema":"character-interactions@0.1.0",
  "reactionSchema":"reaction-chain@0.1.0",
  "subject":"Player",
  "interactions":[
    {"id":"character.click","code":2,"label":"Click character","description":"Another player activates the character directly. Pointer, agent, and remote clients dispatch the same registered interaction.","source":{"kind":"player","registrationRequired":false}},
    {"id":"character.drop_registered","code":3,"label":"Drop registered object","description":"Another player places a registered interactable object onto the character.","source":{"kind":"interactable","registrationRequired":true}}
  ]
}"#;

pub const ACTION_SCHEMAS_JSON: &str = r#"[
  {"name":"move_forward","description":"Move up on the 2D scene.","parameters":{"type":"object","properties":{"amount":{"type":"number"}},"required":["amount"]}},
  {"name":"move_backward","description":"Move down on the 2D scene.","parameters":{"type":"object","properties":{"amount":{"type":"number"}},"required":["amount"]}},
  {"name":"strafe_left","description":"Move left on the 2D scene.","parameters":{"type":"object","properties":{"amount":{"type":"number"}},"required":["amount"]}},
  {"name":"strafe_right","description":"Move right on the 2D scene.","parameters":{"type":"object","properties":{"amount":{"type":"number"}},"required":["amount"]}},
  {"name":"look","description":"Set the character facing on the 2D scene.","parameters":{"type":"object","properties":{"direction":{"type":"number"}},"required":["direction"]}},
  {"name":"jump","description":"Apply a temporary 2D sprite elevation while grounded.","parameters":{"type":"object","properties":{"amount":{"type":"number"}},"required":["amount"]}},
  {"name":"crouch","description":"Play the seated transition without changing world position.","parameters":{"type":"object","properties":{},"required":[]}},
  {"name":"sprint","description":"Toggle the 2D movement speed multiplier.","parameters":{"type":"object","properties":{"active":{"type":"boolean"}},"required":["active"]}},
  {"name":"toggle_hud","description":"Toggle the local gameplay HUD.","parameters":{"type":"object","properties":{},"required":[]}}
]"#;

pub const ANIMATION_GRAPHS_JSON: &str = r#"{
  "schema":"bitmap-animation-graphs@0.1.0",
  "graphs":[
    {"id":"idle","action":"no_input","label":"Idle awareness","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"steady"},{"id":"look","clip":"blink-look-around","role":"ambient"}],"edges":[{"from":"idle","to":"look","when":"ambient.look"},{"from":"look","to":"idle","when":"clip.complete"}]},
    {"id":"move-forward","action":"move_forward","label":"Move forward","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"walk","clip":"walk-forward","role":"loop"}],"edges":[{"from":"idle","to":"walk","when":"input.active"},{"from":"walk","to":"idle","when":"input.release"}]},
    {"id":"move-backward","action":"move_backward","label":"Move backward","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"walk","clip":"walk-forward","role":"direction-safe-fallback"}],"edges":[{"from":"idle","to":"walk","when":"input.active"},{"from":"walk","to":"idle","when":"input.release"}]},
    {"id":"move-left","action":"strafe_left","label":"Move left","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"walk","clip":"walk","role":"loop"}],"edges":[{"from":"idle","to":"walk","when":"input.active"},{"from":"walk","to":"idle","when":"input.release"}]},
    {"id":"move-right","action":"strafe_right","label":"Move right","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"walk","clip":"walk-right","role":"loop"}],"edges":[{"from":"idle","to":"walk","when":"input.active"},{"from":"walk","to":"idle","when":"input.release"}]},
    {"id":"sprint-left","action":"sprint","label":"Sprint left","status":"continuous","nodes":[{"id":"walk","clip":"walk","role":"entry"},{"id":"run","clip":"run","role":"loop"}],"edges":[{"from":"walk","to":"run","when":"sprint.active"},{"from":"run","to":"walk","when":"sprint.release"}]},
    {"id":"sprint-right","action":"sprint","label":"Sprint right","status":"continuous","nodes":[{"id":"walk","clip":"walk-right","role":"entry"},{"id":"run","clip":"run-right","role":"loop"}],"edges":[{"from":"walk","to":"run","when":"sprint.active"},{"from":"run","to":"walk","when":"sprint.release"}]},
    {"id":"sprint-forward","action":"sprint","label":"Sprint forward/back","status":"direction-safe-fallback","nodes":[{"id":"walk","clip":"walk-forward","role":"entry"},{"id":"fast-walk","clip":"walk-forward","role":"loop"}],"edges":[{"from":"walk","to":"fast-walk","when":"sprint.active"},{"from":"fast-walk","to":"walk","when":"sprint.release"}]},
    {"id":"jump-left","action":"jump","label":"Jump left","status":"exact-boundaries","nodes":[{"id":"launch","clip":"jump","role":"rising"},{"id":"fall","clip":"fall","role":"falling"},{"id":"land","clip":"land","role":"landing"},{"id":"idle","clip":"idle-breathing","role":"exit"}],"edges":[{"from":"launch","to":"fall","when":"vertical_velocity.lt.0","continuity":"byte-identical-boundary"},{"from":"fall","to":"land","when":"grounded","continuity":"byte-identical-boundary"},{"from":"land","to":"idle","when":"clip.complete"}]},
    {"id":"jump-right","action":"jump","label":"Jump right","status":"exact-boundaries","nodes":[{"id":"launch","clip":"jump-right","role":"rising"},{"id":"fall","clip":"fall-right","role":"falling"},{"id":"land","clip":"land-right","role":"landing"},{"id":"idle","clip":"idle-breathing","role":"exit"}],"edges":[{"from":"launch","to":"fall","when":"vertical_velocity.lt.0","continuity":"byte-identical-boundary"},{"from":"fall","to":"land","when":"grounded","continuity":"byte-identical-boundary"},{"from":"land","to":"idle","when":"clip.complete"}]},
    {"id":"crouch","action":"crouch","label":"Sit / stand","status":"exact-reverse-boundaries","nodes":[{"id":"standing","clip":"idle-breathing","role":"entry"},{"id":"sit","clip":"sit-down","role":"transition"},{"id":"seated","clip":"sit-down","frame":"last","role":"hold"},{"id":"stand","clip":"stand-up","role":"transition"}],"edges":[{"from":"standing","to":"sit","when":"crouch"},{"from":"sit","to":"seated","when":"clip.complete"},{"from":"seated","to":"stand","when":"crouch_or_move","continuity":"byte-identical-boundary"},{"from":"stand","to":"standing","when":"clip.complete","continuity":"byte-identical-boundary"}]},
    {"id":"look","action":"look","label":"Look / blink","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"look","clip":"blink-look-around","role":"one-shot"}],"edges":[{"from":"idle","to":"look","when":"look"},{"from":"look","to":"idle","when":"clip.complete"}]},
    {"id":"toggle-hud","action":"toggle_hud","label":"Toggle HUD","status":"interface-only","nodes":[{"id":"preserve","clip":"idle-breathing","role":"animation-unchanged"}],"edges":[]},
    {"id":"tail-swish","action":"emote.tail","label":"Tail swish","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"emote","clip":"tail-swish","role":"loop"}],"edges":[{"from":"idle","to":"emote","when":"emote.tail"},{"from":"emote","to":"idle","when":"cancel"}]},
    {"id":"grooming","action":"emote.groom","label":"Grooming","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"emote","clip":"grooming","role":"loop"}],"edges":[{"from":"idle","to":"emote","when":"emote.groom"},{"from":"emote","to":"idle","when":"cancel"}]},
    {"id":"happy","action":"emote.happy","label":"Happy / interact","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"emote","clip":"happy","role":"one-shot"}],"edges":[{"from":"idle","to":"emote","when":"emote_or_interact"},{"from":"emote","to":"idle","when":"clip.complete"}]},
    {"id":"startled","action":"emote.startled","label":"Startled","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"emote","clip":"startled","role":"one-shot"}],"edges":[{"from":"idle","to":"emote","when":"emote.startled"},{"from":"emote","to":"idle","when":"clip.complete"}]},
    {"id":"annoyed","action":"emote.annoyed","label":"Annoyed","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"emote","clip":"annoyed","role":"one-shot"}],"edges":[{"from":"idle","to":"emote","when":"emote.annoyed"},{"from":"emote","to":"idle","when":"clip.complete"}]},
    {"id":"turn","action":"turn","label":"Turn around","status":"continuous","nodes":[{"id":"idle","clip":"idle-breathing","role":"entry"},{"id":"turn","clip":"turn-around","role":"one-shot"}],"edges":[{"from":"idle","to":"turn","when":"turn"},{"from":"turn","to":"idle","when":"clip.complete"}]}
  ]
}"#;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Vec2 {
    pub x: f32,
    pub y: f32,
}

impl Vec2 {
    pub const fn new(x: f32, y: f32) -> Self {
        Self { x, y }
    }

    pub fn distance(self, other: Self) -> f32 {
        let dx = self.x - other.x;
        let dy = self.y - other.y;
        (dx * dx + dy * dy).sqrt()
    }
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Facing {
    Up = 0,
    Right = 1,
    Down = 2,
    Left = 3,
}

impl Facing {
    pub fn from_code(value: f32) -> Self {
        match value.round() as u32 {
            1 => Self::Right,
            2 => Self::Down,
            3 => Self::Left,
            _ => Self::Up,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PlayerPose {
    pub position: Vec2,
    pub facing: Facing,
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ActionId {
    MoveForward = 1,
    MoveBackward = 2,
    StrafeLeft = 3,
    StrafeRight = 4,
    Look = 5,
    Jump = 6,
    Crouch = 7,
    Sprint = 8,
    ToggleHud = 9,
}

impl ActionId {
    pub const fn bit(self) -> u32 {
        1 << (self as u32)
    }
}

impl TryFrom<u32> for ActionId {
    type Error = ();

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        match value {
            1 => Ok(Self::MoveForward),
            2 => Ok(Self::MoveBackward),
            3 => Ok(Self::StrafeLeft),
            4 => Ok(Self::StrafeRight),
            5 => Ok(Self::Look),
            6 => Ok(Self::Jump),
            7 => Ok(Self::Crouch),
            8 => Ok(Self::Sprint),
            9 => Ok(Self::ToggleHud),
            _ => Err(()),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PlayerAction {
    pub id: ActionId,
    pub value: f32,
}

#[repr(transparent)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InteractionId(pub u32);

#[allow(non_upper_case_globals)]
impl InteractionId {
    pub const Inspect: Self = Self(1);
    pub const CharacterClick: Self = Self(2);
    pub const CharacterDropRegistered: Self = Self(3);

    pub const fn code(self) -> u32 {
        self.0
    }
}

impl TryFrom<u32> for InteractionId {
    type Error = ();

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        (value > 0).then_some(Self(value)).ok_or(())
    }
}

impl InteractionId {
    pub const fn is_character_interaction(self) -> bool {
        matches!(self, Self::CharacterClick | Self::CharacterDropRegistered)
    }
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ResultCode {
    Success = 1,
    ActionNotFound = 2,
    ActionUnavailable = 3,
    AlreadyAirborne = 4,
    TooFar = 5,
    InteractionNotFound = 6,
    SourceNotRegistered = 7,
    ReactionChainFull = 8,
    ReactionUnavailable = 9,
    InteractionLocked = 10,
    InteractionRegistryFull = 11,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InteractionResult {
    pub success: bool,
    pub code: ResultCode,
}

impl InteractionResult {
    pub const fn success() -> Self {
        Self {
            success: true,
            code: ResultCode::Success,
        }
    }

    pub const fn failure(code: ResultCode) -> Self {
        Self {
            success: false,
            code,
        }
    }
}

pub struct InteractionRequest {
    pub action: InteractionId,
    pub actor_position: Vec2,
    pub actor_level: u32,
}

pub struct InteractionData<'a> {
    pub action: InteractionId,
    pub target: &'a dyn IInteractable,
}

pub trait IState {
    fn enter(&mut self) {}
    fn update(&mut self) {}
    fn exit(&mut self) {}
    fn available_actions(&self) -> u32;
}

pub trait IInteractable {
    fn id(&self) -> &str;
    fn position(&self) -> Vec2;
    fn radius(&self) -> f32;
    fn get_interactions(&self) -> &[InteractionId];
    fn interact(&self, request: InteractionRequest) -> InteractionResult;
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SessionRole {
    Controller = 1,
    Visitor = 2,
}

impl TryFrom<u32> for SessionRole {
    type Error = ();

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        match value {
            1 => Ok(Self::Controller),
            2 => Ok(Self::Visitor),
            _ => Err(()),
        }
    }
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MotionState {
    Idle = 0,
    Walking = 1,
    Running = 2,
    Jumping = 3,
    Falling = 4,
    Landing = 5,
    Action = 6,
    Seated = 7,
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AnimationId {
    IdleBreathing = 0,
    WalkLeft = 1,
    WalkForward = 2,
    WalkRight = 3,
    Run = 4,
    Jump = 5,
    Fall = 6,
    Land = 7,
    Happy = 8,
    TailSwish = 9,
    Grooming = 10,
    Startled = 11,
    Annoyed = 12,
    SitDown = 13,
    JumpRight = 14,
    FallRight = 15,
    LandRight = 16,
    RunRight = 17,
    StandUp = 18,
    BlinkLookAround = 19,
    TurnAround = 20,
}

impl TryFrom<u32> for AnimationId {
    type Error = ();

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        match value {
            0 => Ok(Self::IdleBreathing),
            1 => Ok(Self::WalkLeft),
            2 => Ok(Self::WalkForward),
            3 => Ok(Self::WalkRight),
            4 => Ok(Self::Run),
            5 => Ok(Self::Jump),
            6 => Ok(Self::Fall),
            7 => Ok(Self::Land),
            8 => Ok(Self::Happy),
            9 => Ok(Self::TailSwish),
            10 => Ok(Self::Grooming),
            11 => Ok(Self::Startled),
            12 => Ok(Self::Annoyed),
            13 => Ok(Self::SitDown),
            14 => Ok(Self::JumpRight),
            15 => Ok(Self::FallRight),
            16 => Ok(Self::LandRight),
            17 => Ok(Self::RunRight),
            18 => Ok(Self::StandUp),
            19 => Ok(Self::BlinkLookAround),
            20 => Ok(Self::TurnAround),
            _ => Err(()),
        }
    }
}
