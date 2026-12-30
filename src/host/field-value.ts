import type { HostProps } from "./types.ts";

export const syncValue = (el: Element, value: string | undefined): void => {
  const input = el as HTMLInputElement;
  if (value !== undefined && input.value !== value) input.value = value;
};
/** What a field shows is what the state says, also after the state has refused a change. */
export const followState = (el: Element, { value, checked }: HostProps): void => {
  const input = el as HTMLInputElement;
  syncValue(input, value);
  if (checked !== undefined && input.checked !== checked) input.checked = checked;
};
