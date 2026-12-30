# Coming from Compose

From https://ahmadnathanfirdaus.github.io/compose-typescript/docs/compose. Written by scripts/make-convert-guides.mjs, so change the page and not this file.

## One screen in both languages

A list of tasks: a text field, a button, rows with a checkbox, and a ViewModel. This is the Kotlin version with Material 3. Imports are left out.

```text TasksScreen.kt
data class Task(val id: Int, val title: String, val isDone: Boolean = false)

class TasksViewModel : ViewModel() {
    private val _tasks = MutableStateFlow(emptyList<Task>())
    val tasks: StateFlow<List<Task>> = _tasks.asStateFlow()
    private var nextId = 0

    fun add(title: String) {
        val task = Task(id = nextId++, title = title.trim())
        _tasks.update { it + task }
    }

    fun setDone(id: Int, isDone: Boolean) {
        _tasks.update { tasks -> tasks.map { if (it.id == id) it.copy(isDone = isDone) else it } }
    }

    fun delete(id: Int) {
        _tasks.update { tasks -> tasks.filterNot { it.id == id } }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TasksScreen(viewModel: TasksViewModel = viewModel()) {
    val tasks by viewModel.tasks.collectAsStateWithLifecycle()
    val draft = rememberTextFieldState()
    val canAdd = draft.text.isNotBlank()

    fun add() {
        if (draft.text.isBlank()) return
        viewModel.add(draft.text.toString())
        draft.clearText()
    }

    Scaffold(topBar = { TopAppBar(title = { Text("Tasks") }) }) { innerPadding ->
        Column(
            modifier = Modifier.padding(innerPadding).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    state = draft,
                    label = { Text("New task") },
                    lineLimits = TextFieldLineLimits.SingleLine,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    onKeyboardAction = { add() },
                    modifier = Modifier.weight(1f),
                )
                Button(onClick = { add() }, enabled = canAdd) { Text("Add") }
            }
            Text("${tasks.count { !it.isDone }} open")
            LazyColumn {
                items(tasks, key = { it.id }) { task ->
                    TaskRow(
                        task = task,
                        onDoneChange = { viewModel.setDone(task.id, it) },
                        onDelete = { viewModel.delete(task.id) },
                    )
                }
            }
        }
    }
}

@Composable
private fun TaskRow(task: Task, onDoneChange: (Boolean) -> Unit, onDelete: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Row(
            modifier = Modifier
                .weight(1f)
                .heightIn(min = 48.dp)
                .toggleable(value = task.isDone, role = Role.Checkbox, onValueChange = onDoneChange),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Checkbox(checked = task.isDone, onCheckedChange = null)
            Text(task.title)
        }
        TextButton(onClick = onDelete) { Text("Delete") }
    }
}
```

This is the same screen here. To run it, make a project with Compose UI as in [Getting started](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/getting-started), and put this into `src/pages/index.ts`.

```ts src/pages/index.ts
import {
  Alignment, Arrangement, Column, LazyColumn, Modifier, Row, ViewModel,
  mutableStateOf, rememberSaveable, rememberViewModel, type State,
} from "compose-typescript";
import { Button, Checkbox, Scaffold, Text, TextField, TopAppBar } from "compose-typescript/ui";

interface Task {
  readonly id: number;
  readonly title: string;
  readonly isDone: boolean;
}

class TasksViewModel extends ViewModel {
  private readonly _tasks = mutableStateOf<readonly Task[]>([]);
  readonly tasks: State<readonly Task[]> = this._tasks;
  private nextId = 0;

  add(title: string) {
    const task = { id: this.nextId++, title: title.trim(), isDone: false };
    this._tasks.value = [...this._tasks.value, task];
  }

  setDone(id: number, isDone: boolean) {
    this._tasks.value = this._tasks.value.map((task) => (task.id === id ? { ...task, isDone } : task));
  }

  delete(id: number) {
    this._tasks.value = this._tasks.value.filter((task) => task.id !== id);
  }
}

const TasksScreen = () => {
  const viewModel = rememberViewModel(() => new TasksViewModel());
  const tasks = viewModel.tasks.value;
  const draft = rememberSaveable(() => mutableStateOf(""));
  const canAdd = draft.value.trim() !== "";

  const add = () => {
    if (!canAdd) return;
    viewModel.add(draft.value);
    draft.value = "";
  };

  Scaffold({ topBar: () => TopAppBar({ title: "Tasks" }) }, () => {
    Column({ modifier: Modifier.padding(16), verticalArrangement: Arrangement.spacedBy(8) }, () => {
      Row({
        modifier: Modifier.fillMaxWidth(),
        verticalAlignment: Alignment.Bottom,
        horizontalArrangement: Arrangement.spacedBy(8),
      }, () => {
        TextField({
          label: "New task",
          value: draft.value,
          onValueChange: (text) => { draft.value = text; },
          onSubmit: add,
          modifier: Modifier.weight(1),
        });
        Button({ onClick: add, enabled: canAdd }, () => Text("Add"));
      });
      Text(`${tasks.filter((task) => !task.isDone).length} open`);
      LazyColumn({ label: "Tasks" }, ({ items }) => {
        items(tasks, { key: (task) => task.id }, (task) => {
          TaskRow({
            task,
            onDoneChange: (isDone) => viewModel.setDone(task.id, isDone),
            onDelete: () => viewModel.delete(task.id),
          });
        });
      });
    });
  });
};
export default TasksScreen;

interface TaskRowProps {
  task: Task;
  onDoneChange: (isDone: boolean) => void;
  onDelete: () => void;
}

const TaskRow = ({ task, onDoneChange, onDelete }: TaskRowProps) => {
  Row({ modifier: Modifier.fillMaxWidth(), verticalAlignment: Alignment.CenterVertically }, () => {
    Checkbox({
      label: task.title,
      checked: task.isDone,
      onCheckedChange: onDoneChange,
      modifier: Modifier.weight(1),
    });
    Button({ variant: "text", onClick: onDelete }, () => Text("Delete"));
  });
};
```

What to look at when you compare them:

- **State.** `_tasks` is `mutableStateOf`, and the screen reads `.value`. There is no flow in between, and nothing to collect. `State` is the type that can only be read, as in Compose.
- **Data classes.** An object with `readonly` fields takes their place, and `{ ...task, isDone }` is `copy()`. Always make a new list or object, because [changes inside an old one go unnoticed](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/composables#skipped-by-mistake).
- **The text field.** It gets a value and tells you about changes. The text is kept with `rememberSaveable`, because `rememberTextFieldState` saves it too.
- **Labels.** `Checkbox` and `TextField` ask for a `label`. It names the control for screen readers, and pressing it works too, so the row needs no `toggleable`.
- **Padding.** `Scaffold` passes no `innerPadding`. Its content starts below the bar.
- **Scrolling.** By default a `LazyColumn` scrolls with the page, so here the text field scrolls away with the rows. With `scroll: "self"` and a height it scrolls by itself.

## The same

- Composables, recomposition, and skipping, including lambdas that keep their identity.
- `mutableStateOf`, `derivedStateOf`, `remember` with keys, `key`, `snapshotFlow`, `produceState`, `movableContentOf`, `retain`.
- `LaunchedEffect`, `DisposableEffect`, `SideEffect`, `rememberCoroutineScope`, `rememberUpdatedState`.
- `CompositionLocal` in both kinds.
- The components of Material by their names, in [Compose UI](https://ahmadnathanfirdaus.github.io/compose-typescript/ui/components). [Compose Material](https://ahmadnathanfirdaus.github.io/compose-typescript/material/) has the look of Material Design, with the names that it has on the web. Lazy lists with keys and sticky headers, pagers, and `SharedTransitionLayout`.
- The animation functions, and the formulas behind springs and curves, which are translated from AndroidX.

## Different

### Arguments come in an object

A call in Kotlin relies on three things that TypeScript does not have:

- **Named arguments.** TypeScript knows arguments by their place only. In an object, every value has a name again.
- **Defaults that can be skipped.** With arguments in a row, you would have to write `undefined` for each one before the one you want. From an object, you leave out what you do not need.
- **Trailing lambdas.** A function always goes inside the parentheses. The content is the last argument, so the code still reads from top to bottom.

```ts
const Greeting = (name: string, onClose: () => void) => {
  // Kotlin: Column(modifier = Modifier.padding(16.dp)) { ... }
  Column({ modifier: Modifier.padding(16) }, () => {
    // Kotlin: Text("Hello, $name", style = MaterialTheme.typography.titleMedium)
    Text(`Hello, ${name}`, { style: Typography.title });
    // Kotlin: Button(onClick = onClose) { Text("Close") }
    Button({ onClick: onClose }, () => Text("Close"));
  });
};
```

These are the shapes that you will meet:

| Shape | Examples |
|---|---|
| options, then content | `Button({ onClick }, () => ...)`, `Scaffold({ topBar }, () => ...)` |
| content alone, when no option is needed | `Column(() => ...)`, and the same for `Row`, `Box`, `Card`, and `Surface` |
| the one thing it cannot do without, then options | `Text("Hi", { color })`, `Icon(path, { size: 18 })` |
| only options | `TextField({ label, value, onValueChange })`, `Checkbox({ ... })` |

- Other slots, such as `topBar` or `leadingIcon`, are functions among the options.
- Where Kotlin has a receiver, the content gets an argument. `LazyColumn { items(...) }` becomes `LazyColumn({}, ({ items }) => { items(...); })`. `Modifier.weight()` needs no scope.
- Write your own composables as you like. Two arguments in a row are fine, as in `Greeting`. With more than that, take an object, as `TaskRow` does.
- A new object on every run does not stop [skipping](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/composables#running-again). What is in it is compared.

### State is read with `.value`

Kotlin has `var count by remember { ... }`. TypeScript has no delegates, so it is always `count.value`.

### Pixels, not dp

A number is a CSS pixel, which is about one dp. Text sizes can be given in `rem`, so they follow the text size that someone chose in the browser.

### Modifiers have no order

They all land on one HTML element. `padding().background()` equals `background().padding()`. Wrap with a `Box` when you need layers. More on this in [Modifiers](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/styling#the-order-does-not-matter).

### The browser does the layout

There is no measure pass for `Row`, `Column`, and `Box`; they are CSS. That makes them right in exported HTML. It also means that you cannot ask for a size while composing, except in `BoxWithConstraints` and `Layout`, which run in the browser.

### Coroutines are promises

A block is an `async` function with an `AbortSignal`. Kotlin stops a cancelled coroutine at the next suspension point. A JavaScript function goes on, so check `signal.aborted` after an `await`, or pass the signal to what you call.

### Composables are found by name

The compiler plugin of Kotlin knows types and annotations. Here the name decides. The [rules and limits](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/composables#how-it-finds-composables) are short, and worth reading once.

### A ViewModel ends with its page

On Android it stays as long as its screen is on the back stack. Here it is cleared as soon as another page is shown, and the back button makes a new one. Turning the phone does not matter, because the page is not made anew.

To keep one for the way back, hold it with `retain`:

```ts
class FilterViewModel extends ViewModel {
  readonly query = mutableStateOf("");
}

const SearchPage = () => {
  const viewModel = retain(() => new FilterViewModel(), { onRelease: (old) => old.clear() });
  TextField({ label: "Search", value: viewModel.query.value, onValueChange: (text) => { viewModel.query.value = text; } });
};
```

### Saved state belongs to a step in the history

`rememberSaveable` survives a reload and the back button. Opening the page again through a link starts clean.

### Back is the history of the browser

There is no `BackHandler`. Overlays have `dismissOnBack`, and `rememberNavigationBlocker()` asks before a page with changes is left.

## In place of the libraries you know

### NavHost

There is no graph. Every file in `src/pages` is a screen, and its place in the folder is its address. [Pages and data](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/pages) has the details.

| Navigation Compose | Here |
|---|---|
| `composable<Task> { ... }` | the file `src/pages/tasks/[id].ts`, which exports the composable |
| `navController.navigate(Task(id = 7))` | `Link({ href: "/tasks/7" }, ...)`, or `router.navigate("/tasks/7")` in an event handler |
| `backStackEntry.toRoute<Task>()` | `params.id` of the page, or `rememberRoute().params.id` elsewhere |
| `navController.popBackStack()` | `router.back()`. Whoever opened this page through a link has no page before it, and goes to the first page of the app, or to the one you name: `router.back(router.href("/tasks"))` |
| Bars around the `NavHost` | the [layout](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/pages#layout) in `createApp()` |

```ts src/pages/tasks/[id].ts
import { Link, LocalRouter, type PageProps } from "compose-typescript";
import { Button, Text } from "compose-typescript/ui";

export const rendering = "browser";

const TaskPage = ({ params }: PageProps) => {
  const router = LocalRouter.current;
  Text(`Task ${params.id}`, { as: "h1" });
  Link({ href: "/" }, () => Text("All tasks"));
  Button({ onClick: () => router.navigate("/", { replace: true }) }, () => Text("Done"));
};
export default TaskPage;
```

- An argument is a part of the address, so it is always text. Turn it into a number yourself.
- `LocalRouter.current` is read while composing, like every CompositionLocal. The click handler uses what was read.
- `replace: true` puts the next page in the place of this one, so the back button skips it.
- Use `Link` for everything that leads to a page. People can open a link in a new tab, and search engines follow it.
- `NavDisplay` of Navigation 3 shows a list that you change yourself. There is no such list here. The browser keeps the history, and does not tell you what is in it.
- By default, pages become HTML while you build. `rendering = "browser"` makes this one on the device, because nobody knows all the numbers in advance. The host then has to answer unknown addresses with the file `200.html` from the build. For an app where every page works like that, see [An app in the browser](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/rendering#an-app-in-the-browser).

### Retrofit

`createHttpClient()` from `compose-typescript/network` sends the requests. You write a function for each one, not an interface with annotations.

```ts src/data/task-api.ts
import { createHttpClient } from "compose-typescript/network";

interface Task { id: number; title: string; isDone: boolean }

const http = createHttpClient({ baseUrl: "https://api.example.com" });

export const taskApi = {
  // Kotlin: @GET("tasks") suspend fun list(@Query("limit") limit: Int): List<Task>
  list: (limit: number, signal: AbortSignal) => http.get<Task[]>("/tasks", { query: { limit }, signal }),
  // Kotlin: @POST("tasks") suspend fun add(@Body task: NewTask): Task
  add: (title: string, signal: AbortSignal) => http.post<Task>("/tasks", { title }, { signal }),
};
```

- There is no converter to add. JSON is read and written for you, but nothing checks that the answer has the type you named. A date stays a text.
- The signal comes from `viewModelScope.launch()` or `LaunchedEffect`, and cancels the request.
- A server on another address has to allow your site to read its answers (CORS). Android has no such rule, so an API that works in your app may refuse the browser.

Timeouts, retries, errors, interceptors, and the cache are on the page about [networking](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/networking).

### Room

Nothing here takes its place. There is no database, no query that tells you about changes, and no migration. This is what there is:

| To keep | Use |
|---|---|
| what someone typed or chose on a page, until the tab is closed | `rememberSaveable` |
| answers of a server, for some time in memory | the [cache](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/networking#keeping-answers) of the network client |
| changes that were made while offline, until they can be sent | the [queue](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/pwa#what-is-stored) of an installable app |
| small things for good, such as settings | [`storedStateOf`](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/state#for-good) |
| many records, or a search in them | IndexedDB of the browser, or a library for it from npm |

`storedStateOf` is close to DataStore. It is a state, so the screen follows a change without a flow.

```ts src/data/saved-tasks.ts
import { storedStateOf } from "compose-typescript/storage";

interface Task { id: number; title: string; isDone: boolean }

export const savedTasks = storedStateOf<readonly Task[]>("tasks", []);
```

- It keeps one value as a whole, and is made for little. Browsers give a site about 5 MB for all of it.
- While a page is exported, it has the default. The stored value arrives when the page has come to life.
- People can clear it, and so can the browser when it runs out of space.

### Hilt

Nothing is injected. A ViewModel takes what it needs in its constructor, and you pass it.

| Hilt | Here |
|---|---|
| `@HiltViewModel class TasksViewModel @Inject constructor(...)` | `class TasksViewModel extends ViewModel` with a constructor |
| `hiltViewModel()` | `rememberViewModel(() => new TasksViewModel(tasks))` |
| `viewModel(key = id)` | `rememberViewModel(id, () => new TaskViewModel(id))` |
| `@Module` with `@Provides` or `@Binds` | one file that makes the objects, such as `src/di/container.ts` |
| `@Singleton` | a `const` at the top of that file |
| `@TestInstallIn` | another object for the constructor in the test |

TypeScript complains when an argument is missing, so a mistake shows up before the app runs. The whole example, with an interface in `domain`, is in [ViewModels and layers](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/architecture).

> On pages that are [made for every request](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/rendering#pages-per-request), a `const` is shared by all visitors. Do not keep anything personal in it.

## Names that changed

| Compose | Here |
|---|---|
| `OutlinedTextField`, `TextField` | `TextField`, and `TextField({ variant: "filled" })` |
| `OutlinedButton`, `TextButton`, `FilledTonalButton`, `ElevatedButton` | `Button` with `variant: "outlined"`, `"text"`, `"tonal"`, or `"elevated"` |
| `OutlinedCard`, `ElevatedCard` | `Card` with `variant: "outlined"` or `"elevated"` |
| `CenterAlignedTopAppBar`, `MediumTopAppBar`, `LargeTopAppBar` | `TopAppBar` with `variant: "centerAligned"`, `"medium"`, or `"large"` |
| `PrimaryTabRow` with `Tab` | `Tabs`, or `NavigationTabs` when every tab is a page |
| `TooltipBox` | `Tooltip`, or `RichTooltip` with a title and an action |
| `if (isOpen) AlertDialog(...)` | `AlertDialog({ open: isOpen.value, ... })`, so it can also fade out |
| `ExposedDropdownMenuBox` | `Autocomplete`, or `SearchableSelect` for a long list |
| `snackbarHostState.showSnackbar("Saved")` | `state.show("Saved")` of a `SnackbarHostState`, which does not suspend |
| `FlowRow` | `Row({ wrap: true })` |
| `GridCells.Adaptive(140.dp)` | `Grid({ minColumnWidth: 140 })`, and the same for `LazyVerticalGrid` |
| `GridCells.Fixed(2)` | `columns: 2` |
| `collectAsLazyPagingItems()` | `InfiniteList({ pager })` with a [`Pager`](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/lists#page-by-page) |
| `AnnotatedString` | `RichText` with several `Text` inside |
| `MaterialTheme` | `ComposeUiTheme` |
| `headlineMedium`, `titleMedium`, `bodyMedium`, `labelMedium` | `headline`, `title`, `body`, and `label` of `Typography`. Each has a smaller one, such as `titleSmall`. Only `bodyLarge` and `labelLarge` are larger |
| `stringResource(R.string.title)` | `stringResource("title")`, which you [make once](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/languages) with `createStringResources()` |
| `painterResource`, `AsyncImage` | `Image({ src })` |
| `WindowSizeClass` | `Modifier.md()` and `visibleIn()`, or `rememberIsScreenFrom("md")` |
| `Modifier.semantics { contentDescription = "Close" }` | `Modifier.semantics("Close")` |
| `Modifier.testTag()` | the same, and it becomes `data-testid` |
| `rememberLauncherForActivityResult` | `rememberFilePicker` for files, `rememberPermissionState` for [permissions](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/devices) |
| `Log.d("Cart", "opened")` | the same, from [`compose-typescript/log`](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/logging) |

## Missing

- `@Preview` and other tools in an editor.
- `LazyHorizontalGrid`, `FlowColumn`, and `ConstraintLayout`.
- `Modifier.layout`, `drawWithContent`, `drawWithCache`, and `Brush`. There is `Canvas`, `drawBehind()`, and CSS.
- `TextFieldState`. Use a value and `onValueChange`, as in the screen above.
- Dynamic color from a wallpaper. A browser does not know it.
- Actions for accessibility services. Browsers have nothing like custom actions, so every action needs a real button.
- `AndroidView`, window insets as an API, and handwriting. They belong to Android. Room for the notch is part of `Scaffold`.

If you miss something that is not on this list, look at the components [of the framework](https://ahmadnathanfirdaus.github.io/compose-typescript/components), [of Compose UI](https://ahmadnathanfirdaus.github.io/compose-typescript/ui/components), and [of Compose Material](https://ahmadnathanfirdaus.github.io/compose-typescript/material/components).
