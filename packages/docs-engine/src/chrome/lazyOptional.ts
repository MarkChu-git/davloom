import { createElement, use, type ComponentType } from "react";

/** What a part whose code could not be fetched shows by default: nothing. */
const Nothing = () => null;

/** A component whose code loads apart, and a way to start loading it before it is rendered. */
export type OptionalComponent<Props extends object> = ComponentType<Props> & {
  /** Starts loading the code, once: a render after it has come does not wait. */
  readonly preload: () => void;
  /**
   * After a load that failed, starts a new one, and a render waits for it again; does nothing
   * otherwise. For a part a reader asks for again, so that one failed fetch does not leave it out
   * until the page is reloaded.
   */
  readonly retry: () => void;
};

/**
 * A component that loads when it is first rendered, or when `preload` is called, and shows
 * `Failed` (nothing, unless given) when its chunk cannot be fetched, because a deploy replaced it
 * or the network failed: a part that is no more than decoration or a convenience must not take the
 * page down with it.
 *
 * Until the code has come, a render suspends; once it has, the component renders at once, unlike
 * React's `lazy`, which suspends the first render even then. A part React hydrates that suspends is
 * hydrated again only after a pause of about 300 ms, so code preloaded in time keeps that pause off
 * the page.
 */
export const lazyOptional = <Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  Failed: ComponentType<Props> = Nothing,
): OptionalComponent<Props> => {
  let loaded: ComponentType<Props> | undefined;
  let loading: Promise<unknown> | undefined;
  let failed = false;
  const start = (): Promise<unknown> => {
    loading ??= load().then(
      (component) => {
        loaded = component;
      },
      () => {
        failed = true;
        loaded = Failed;
      },
    );
    return loading;
  };
  const Optional = (props: Props) => {
    if (loaded === undefined) use(start());
    // `use` returns once the load has settled, which set `loaded`.
    return createElement(loaded!, props);
  };
  return Object.assign(Optional, {
    preload: () => {
      void start();
    },
    retry: () => {
      if (!failed) return;
      failed = false;
      loaded = undefined;
      loading = undefined;
      void start();
    },
  });
};
