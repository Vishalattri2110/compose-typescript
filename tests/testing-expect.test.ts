import { afterEach, describe, expect, it, vi } from "vitest";
import { Column, DisposableEffect, ViewModel, mutableStateOf, rememberViewModel, type MutableState } from "../src/framework.ts";
import { expectNoLeaks, expectRuns, renderWithRouter } from "../src/testing/index.ts";
import { Button, Text } from "../src/ui/index.ts";

const failure = (work: Promise<void>): Promise<string> => work.then(() => "it passed", (error: Error) => error.message);

describe("expectRuns()", () => {
  const Likes = (count: MutableState<number>) => { Button({ onClick: () => count.value++ }, () => Text(`${count.value} likes`)); };

  it("passes with the right numbers, and says what ran otherwise", async () => {
    const count = mutableStateOf(0);
    const screen = renderWithRouter(() => Column(() => { Text("A long article"); Likes(count); }));
    const press = () => screen.container.querySelector("button")!.click();
    await expectRuns(press, { Text: 1, Column: 0, total: { atMost: 5 } });
    const message = await failure(expectRuns(press, { Text: 2, Column: 1, total: { atMost: 0 }, Likes: 0 }));
    expect(message).toContain("Text ran once, expected 2 times.");
    expect(message).toContain("Column ran not at all, expected once.");
    expect(message).toMatch(/All together ran .+, expected at most not at all\./);
    expect(message).not.toContain("Likes ran");
    expect(message).toMatch(/What ran: .*Text 1/);
    screen.dispose();
  });
});

describe("expectNoLeaks()", () => {
  const timers: ReturnType<typeof setInterval>[] = [];
  const kept: unknown[] = [];
  afterEach(() => {
    for (const timer of timers.splice(0)) clearInterval(timer);
    kept.length = 0;
    vi.restoreAllMocks();
  });
  class NewsViewModel extends ViewModel {
    readonly count = mutableStateOf(0);
    readonly timer = setInterval(() => { this.count.value++; }, 5);
    protected override onCleared() { clearInterval(this.timer); }
  }

  it("passes for a page that cleans up, and for something that is started once", async () => {
    let isStarted = false;
    const Page = () => {
      const vm = rememberViewModel(() => new NewsViewModel());
      DisposableEffect("once", () => {
        if (isStarted) return;
        isStarted = true;
        timers.push(setInterval(() => {}, 1000));
      });
      Text(String(vm.count.value));
    };
    const seen: string[] = [];
    await expectNoLeaks(() => Page(), { url: "/news", times: 4, use: ({ container }) => seen.push(container.textContent!) });
    expect(seen).toEqual(["0", "0", "0", "0"]);
    expect(document.body.childElementCount).toBe(0);
  });

  it("names what goes on, with the line that started it", async () => {
    const Page = () => DisposableEffect("on", () => { timers.push(setInterval(() => {}, 1000)); });
    const message = await failure(expectNoLeaks(() => Page()));
    expect(message).toContain("5 intervals (1000 ms) of Page go on, although what started them is gone.");
    expect(message).toMatch(/testing-expect\.test\.ts:\d+:\d+/);
  });

  it("names ViewModels that stay in memory", async () => {
    const Page = () => { kept.push(rememberViewModel(() => new NewsViewModel())); };
    expect(await failure(expectNoLeaks(() => Page()))).toContain("5 of 5 NewsViewModel are still in memory.");
  });
});
