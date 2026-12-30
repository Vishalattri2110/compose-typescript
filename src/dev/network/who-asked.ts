/** Which ViewModel a request belongs to. Requests carry the signal of the launch() that they are made in. */
import type { Group } from "../../runtime/composer.ts";
import { ViewModel, ViewModelScope } from "../../viewmodel/view-model.ts";
import { rootsOf } from "../panel/composables.ts";

const scopes = new WeakMap<AbortSignal, ViewModelScope>();
const names = new WeakMap<ViewModelScope, string>();

/** The scope does not know its ViewModel, but a composable remembers that. */
const ownerOf = (scope: ViewModelScope): string | null => {
  const look = (g: Group): string | null => {
    const value: unknown = g.result;
    if (value instanceof ViewModel && value.viewModelScope === scope) return value.constructor.name;
    for (const child of g.children) {
      const found = look(child);
      if (found) return found;
    }
    return null;
  };
  for (const root of rootsOf()) {
    const found = look(root);
    if (found) return found;
  }
  return null;
};

/** null for a request without the signal, and for a ViewModel that no composable remembers. */
export const viewModelOf = (signal: AbortSignal | undefined): string | null => {
  const scope = signal && scopes.get(signal);
  if (!scope) return null;
  const known = names.get(scope);
  if (known) return known;
  const name = ownerOf(scope);
  if (name) names.set(scope, name);
  return name;
};

/** From the outside, so that a ViewModel has nothing to carry for this in a build. Returns a function that stops it. */
export const watchScopes = (): (() => void) => {
  const { launch } = ViewModelScope.prototype;
  ViewModelScope.prototype.launch = function (block) {
    return launch.call(this, (signal) => {
      scopes.set(signal, this);
      return block(signal);
    });
  };
  return () => { ViewModelScope.prototype.launch = launch; };
};
