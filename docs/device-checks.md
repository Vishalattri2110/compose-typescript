# Checks on real devices

Programs have checked names, roles, states, keys, the focus, sizes, and gestures. They cannot hear what a screen reader says, and they have no real finger, keyboard, or camera. That is what this list is for.

- Each part takes 20 minutes at most. One part, or a few rows of one, already helps.
- You need no code and no account besides one on GitHub.
- All pages start with `https://ahmadnathanfirdaus.github.io/compose-typescript`. The address in a row comes after that. "Live example" is the box at the top of such a page.
- Write down the device, the version of its system, and the browser. For each row, write "yes", or what you heard or saw instead. The exact words may differ. What matters is that you know what it is, what state it is in, and what just happened.

What to report in any case: something that is said twice, something that is silent, a place you cannot leave, and starting again at the top of the page for no reason.

## iPhone with VoiceOver

Settings, Accessibility, VoiceOver. It helps to turn on "Accessibility Shortcut" there, so three presses of the side button switch it on and off. Swipe right for the next thing, and double-tap to press. Use Safari.

| # | Page | What to do | What you should hear or see |
|---|---|---|---|
| 1 | `/ui/components/dialog` | Press "Delete the draft". Swipe to the end of the dialog and back. Press "Keep". | "Delete this draft?" and its text are read. You cannot get to the page behind it. Afterwards you are on "Delete the draft" again, not at the top. |
| 2 | same page, second example | Press "Bottom sheet". Close it with "Close", then open it again and make the two-finger Z. | Each time you are back on the button "Bottom sheet". |
| 3 | `/ui/components/select`, "City" | Open it, type "port", choose the second one. | The number of results, once, after you stop typing. Then the name of the option and that it is selected. The field "Search" and the list are both in view above the keyboard. The same in the third example, "What can you help with?". |
| 4 | `/ui/components/date-picker` | Open the calendar, press "Next month" twice, choose a day. | The month after each press. A day is read with its whole date. After choosing, you are back at the field, which has the new date. |
| 5 | `/ui/components/time-picker`, "Alarm" | Go to "Hours" and swipe up and down with one finger. | The hour changes and is read. |
| 6 | `/ui/components/slider` | Swipe up and down on "Volume" and on "Lowest price". | "50%", and an amount in Rp. |
| 7 | `/ui/components/table`, then `/ui/components/data-table` | Turn the rotor to "Rows" or move through the cells. In the second table press "Height" in the head. | The head of the column before a cell. After the press, that the column is sorted. |
| 8 | `/ui/components/swipe-to-dismiss` | Swipe through the list and press "Delete Water the fern". | The button is found, although nobody sees it. Afterwards you are on the next task. |
| 9 | `/ui/components/snackbar` | Press "Archive", and find "Undo" within some seconds. | "Archived" is read without moving. "Undo" can be reached and brings it back. |
| 10 | `/material/components/stepper`, second example | Press "Continue" twice. | You are on the name of the next step each time. |
| 11 | `/ui/components/carousel` | Swipe through the days, and with three fingers to the side. | Each day once, also those that were out of view. |

## Android with TalkBack

Settings, Accessibility, TalkBack. Holding both volume keys switches it on and off. Swipe right for the next thing, and double-tap to press. Use Chrome.

| # | Page | What to do | What you should hear or see |
|---|---|---|---|
| 1 | `/material/components/dialog`, second example | Open it, type a name in the first field, go back with the back gesture. | The name of the dialog, then the field. The field and the buttons stay above the keyboard. Afterwards you are on the button that opened it. |
| 2 | `/ui/components/context-menu` | Double-tap a message and hold the second tap. Choose "Delete". | A menu opens and its first item is read. Nothing jumps to the top when you let go. |
| 3 | `/material/components/autocomplete` | Double-tap "What is broken?", type "la", choose an option. | The number of options once, then the option, then the field with its value. |
| 4 | `/material/components/date-picker` | Open "Repair day", go to another month, choose a Saturday, then try a Monday. | The month, and the whole date of a day. Days that cannot be chosen are "disabled". |
| 5 | `/ui/components/slider` | Change "Volume" with the volume keys or by swiping up and down. | The new value in percent. |
| 6 | `/components/gestures` | Find the button for moving "Museum". Double-tap it and hold the second tap, then drag. Once more without TalkBack. | "Picked up Museum, 3 of 4", each new place, and where it was dropped. |
| 7 | `/ui/components/tree-view` | Open "Recipes" and choose something in it. | Whether it is open, on which level you are, and what is selected. |
| 8 | `/ui/components/tabs` | Choose "Times", then go on to its content. | "Selected", "2 of 3", and then the text of that tab. |
| 9 | `/ui/components/otp-field` | Type six digits. | Each digit, and the hint "Six digits". No field per digit. |
| 10 | `/ui/components/bottom-sheet` | Press the handle, then go through the stops. | "Expanded" or "collapsed". All five stops can be reached. |
| 11 | `/ui/components/ui-state` | Press "Load and fail", then "Try again". | "Loading the forecast", and then that it could not be loaded, once each. |

## Windows with NVDA

NVDA is free: nvaccess.org. Insert and Q ends it. Use Firefox or Chrome, and leave the mouse alone. Row 9 needs no screen reader.

| # | Page | What to do | What you should hear or see |
|---|---|---|---|
| 1 | `/ui/components/menu` | Tab to "View", press Enter, go through everything with the arrow keys, also into "Export". Escape twice. | "Menu", the state of "Ruler", the group "Zoom", "submenu" for "Export". Then "View" again. |
| 2 | `/ui/components/data-table` | Go into the table with T, and move with Ctrl, Alt, and the arrow keys. Press Enter on "Plant". Type "fern" in the search. | Heads of rows and columns with each cell. That it is sorted. "6 plants" once, and not a number for every letter. |
| 3 | `/ui/components/date-picker` | Open the calendar with Enter. Use the arrow keys, Page Down, and Escape. | Each day with its whole date, once. The month is not said a second time. |
| 4 | `/ui/components/tree-view` | Go through it with the arrow keys, open and close, and type "l". | "Expanded" and "collapsed", the level, and "3 of 3" for "Letter.txt". |
| 5 | `/ui/components/image-tools` | Tab to "Part to keep". Press the arrow keys, plus, and minus. | The keys move and zoom the picture without pressing Insert and Space first. |
| 6 | `/ui/components/text-field`, last example | Tab to "Subscribe" without typing anything, and press Enter. | "Write to me every week" is not called invalid on the way there. After Enter you are in "Email" and hear its mistake. |
| 7 | `/material/components/transfer-list` | Mark two things with Space, move them with the button. | "Selected" for each, then "2 moved to In the box". You stay on the button, which is now unavailable. |
| 8 | `/ui/components/bar-chart` | Tab to the chart, use the arrow keys. Then go on with the down arrow. | A value with its name for each key. Below the chart, the same numbers as a table. |
| 9 | `/ui/components/button`, `/ui/components/checkbox`, `/material/components/slider` | Turn on a contrast theme: left Alt, left Shift, and Print Screen. | Buttons have a line, a mark is visible in what is checked, and the focus can be seen everywhere. |

## With time left: a phone without a screen reader

| Page | What to do | What you should see |
|---|---|---|
| `/ui/components/qr-scanner` | Scan a code on paper and on a screen, close, far, and in poor light. Lock the phone meanwhile and come back. | One question for the camera. It goes on after unlocking. The sign of the camera goes out when the dialog closes. |
| `/ui/components/file-upload`, `/ui/components/image-tools` | Take a photo in portrait, choose a HEIC photo, choose one with 48 megapixels. | Upright, in the right colors, and the page does not reload. |
| `/ui/components/video-player` | Full screen, turn the phone, double-tap at a side. | It turns, and it skips without zooming in. |
| `/ui/components/audio-player` | Lock the phone while it plays. | The lock screen shows it and can stop it. |
| `/ui/components/otp-field` | Have a real code sent to you while the field has the focus. | The keyboard offers it. |
| `/ui/components/pull-to-refresh`, `/ui/components/bottom-sheet`, `/ui/components/carousel` | Drag quickly, slowly, and turn around halfway. | It follows the finger. The page does not scroll or reload at the same time. |
| `/ui/components/text-field` | Type a price with an Android keyboard, and some Japanese or Chinese. | No letter is lost or doubled. |
| any page | Set the text of the phone to its largest size. | Nothing is cut off that you need. |

What has no page yet is under `/lab` in the test app: recording sound and video, the light of the camera, compass, vibration, NFC, notifications, uploads that go on after losing the connection, and pinch and rotate.

## Done without a device

In Chromium, and the overlays, the sizes, and the targets also in the WebKit of Playwright:

- The accessibility tree of every page of Compose UI and Compose Material at rest, compared with the ARIA Authoring Practices, and the rules of axe.
- Menus, dialogs, sheets, pickers, selects, trees, tabs, tables, steppers, players, and forms by keyboard: where the focus is after every key, and what live regions say. Also from right to left.
- That the focus can be seen on every stop, in light, dark, and forced colors.
- Every example at 320 px and with text at 200 %: nothing sticks out, and targets are at least 24 px.
- Overlays at 320 × 480, in landscape, and above an on-screen keyboard that was pretended.
- Swiping rows away, sliders, long presses, sheets, and the clock with touch events.
- In Safari of the iOS Simulator, without its keyboard: dialogs, a select, and the date picker open within the screen.

## Known browser limits

- In `LazyVerticalStaggeredGrid`, cards can change columns while scrolling up into a part that was never shown, because their heights are only known then.
- The WebKit of Playwright ends the page as soon as `pushManager.getSubscription()` is called, on any site. Push in Safari can only be checked on a real device.

Collected while building, not all verified:

| Feature | Limit |
|---|---|
| Notifications | iPhone: only after adding the site to the home screen. Android Chrome: only through a service worker |
| Reading the clipboard | Safari and Firefox show a "Paste" button each time |
| Full screen | iPhone: only video |
| Vibration | Not on iPhone |
| Screen recording | Not on phones |
| Battery and connection details | Chrome and Edge only |
| Bluetooth, USB, serial, HID, NFC | Mostly Chrome and Edge; NFC only on Android |
