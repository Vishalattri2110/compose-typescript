/** What has another name since 1.0. Each table is by the entry that the name is imported from. */
const [APP, UI, MATERIAL] = ["compose-typescript", "compose-typescript/ui", "compose-typescript/material"];

/** Names that are imported. */
export const NAMES = {
  [APP]: { TableSort: "SortOrder", LazyItemKey: "ItemKey" },
  "compose-typescript/image": { Orientation: "ExifOrientation" },
  "compose-typescript/audio": { RepeatMode: "PlaylistRepeat" },
  "compose-typescript/passkeys": { PasskeyProblem: "PasskeyErrorKind" },
  [UI]: { Divider: "HorizontalDivider" },
};
/** What a person should look at wherever such a name is used, because the new one is not quite the same. */
export const LOOK_AT = {
  [UI]: { Divider: "HorizontalDivider has no space of its own. Divider had 0.5em above and below, so add Modifier.margin({ vertical: \"0.5em\" }) where it is missing" },
};

/** `at` is the place of the options in the call, from 0. */
const options = (rename, more) => ({ at: 0, rename, ...more });
const onBack = { closeOnBack: "dismissOnBack" };
const combobox = options({ optionText: "optionLabel", optionKey: "optionId" });
const chart = options({ isInteractive: "interactive", mostTableRows: "maxTableRows" });
const charts = (before = "") => Object.fromEntries(["Area", "Bar", "Combo", "Line", "Pie", "Radar", "Scatter"].map((kind) => [`${before}${kind}Chart`, chart]));
const menuItem = options({ hint: "shortcut" }, { inside: { parts: { hint: "shortcut" } } });
const upload = options({ isOffline: "offline" });
const valueText = { valueText: "a function now, which gets the number: (value) => `${value}%`" };

/**
 * Options of functions:
 * - `rename`: old name to new name, and `inside` the same for an object in one of the options
 * - `values`: texts that an option takes
 * - `wrap`: options that were a text and are a function now
 */
export const OPTIONS = {
  [APP]: {
    createApp: { at: 0, values: { rendering: { app: "browser", pages: "export" } } },
    BasicCombobox: combobox,
    BasicMenuItem: options({ autoFocus: "autofocus" }),
    BasicMenuRadioItem: options({ autoFocus: "autofocus" }),
    basicMarquee: options({ delay: "delayMillis" }),
    "Rules.async": { at: 1, rename: { delay: "delayMillis" } },
    BasicBreadcrumbs: options({ wraps: "wrap" }),
    BasicToggleButtonGroup: options({ selection: "selectionMode" }),
    BasicDialog: options(onBack),
  },
  "compose-typescript/building-blocks": { rememberCombobox: combobox, ModalSurface: options(onBack) },
  "compose-typescript/storage": { storedStateOf: { at: 2, rename: { expiresAfterMs: "expiresAfterMillis" } } },
  "compose-typescript/charts": { ...charts("Basic"), BasicChart: chart },
  [UI]: {
    Accordion: options({ initiallyOpen: "initiallyExpanded" }),
    AlertDialog: options({ ...onBack, pending: "loading" }),
    Autocomplete: combobox,
    ChipGroup: options({ selection: "selectionMode" }),
    SecureTextField: options({ showLabel: "revealLabel" }),
    Slider: { at: 0, wrap: valueText },
    VerticalSlider: { at: 0, wrap: valueText },
    ...Object.fromEntries(["Dialog", "Drawer", "FullScreenDialog", "ModalBottomSheet", "SearchBar"].map((name) => [name, options(onBack)])),
  },
  "compose-typescript/ui/charts": charts(),
  "compose-typescript/ui/date": { DatePickerDialog: options(onBack) },
  "compose-typescript/ui/files": { UploadItem: upload, UploadList: upload },
  "compose-typescript/ui/qr": { QrScannerDialog: options(onBack) },
  [MATERIAL]: {
    Dialog: options(onBack), Modal: options(onBack),
    MenuItem: menuItem, MenuCheckboxItem: menuItem, MenuRadioItem: menuItem, SubMenu: menuItem,
  },
  "compose-typescript/material/charts": charts(),
};

/** Composables whose options were behind the content. The number is the place of the content before. */
export const SWAPPED = {
  [APP]: { AnimatedVisibility: 1, AnimatedContent: 1, Crossfade: 1, ExpandableContent: 1 },
  [MATERIAL]: { Collapse: 1, Fade: 1, Grow: 1, Slide: 1, Zoom: 1, StepContent: 0, TimelineSeparator: 0 },
};

/** They gave a State, and give its value now. */
export const PLAIN = { [APP]: { rememberDelayedVisible: true }, "compose-typescript/date": { rememberToday: true } };

/**
 * Members of objects that move through an app, so only a person can tell which object it is. `from` finds the names of such objects:
 * a class, a type, or a function that makes one. The names in `alone` mean nothing else in a project that has such an object, so there it
 * does not matter what the object is called.
 */
export const MEMBERS = [
  { from: ["SnackbarHostState"], plain: ["visible", "current"] },
  { from: ["createRealtimeClient", "createEventStream", "RealtimeClient", "EventStream"], plain: ["isConnected"], alone: ["isConnected"] },
  { from: ["LocalRouter"], plain: ["isNavigating", "direction", "locale"], alone: ["isNavigating"] },
  { from: ["PasskeyError"], renamed: { problem: "kind" } },
  { from: ["rememberCamera", "CameraState"], call: "takePhoto", option: { name: "fileName" } },
  { from: ["rememberNotifications", "NotificationsState"], call: "show", option: { url: "href" } },
];

/** What `endReason` of an animation says. */
export const END_REASONS = { Finished: "finished", BoundReached: "bound-reached", Interrupted: "interrupted", Cancelled: "cancelled" };
