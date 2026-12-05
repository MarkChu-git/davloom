import { lazy, type ComponentType } from "react";

/**
 * A component that loads when it is first rendered, and is left out when its chunk cannot be
 * fetched, because a deploy replaced it or the network failed: a part that is no more than
 * decoration or a convenience must not take the page down with it.
 */
export const lazyOptional = <Props extends object>(load: () => Promise<ComponentType<Props>>) =>
  lazy<ComponentType<Props>>(() =>
    load().then(
      (component) => ({ default: component }),
      () => ({ default: () => null }),
    ),
  );
