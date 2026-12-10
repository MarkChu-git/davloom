import { Suspense, use, type ComponentType } from "react";

// The MDX pages of a site, each loaded only for the page that shows it: the host passes the
// loaders its bundler made (`import.meta.glob("…/*.mdx")` in Vite), so each page is a script of its
// own and a reader of any other page downloads none of it. The components the pages name come from
// the host where it draws a page (`mdxComponents`, with its own if it has any), so a page's script
// holds only its own content, and this module, which a route's loader imports, holds none of them.

/** The components an MDX page names, by name. */
export type MdxComponentMap = Readonly<Record<string, unknown>>;

/** What the build makes of an MDX file (`docsMdx`): its page, as a component. */
export interface MdxModule {
  readonly default: ComponentType<{ readonly components?: MdxComponentMap }>;
}

/**
 * The promise, marked when it settles as React marks the promises it tracks, so React's `use` reads
 * a page that has loaded at once, with no fallback, as a prerender needs.
 */
const tracked = <T,>(promise: Promise<T>): Promise<T> => {
  const marks = promise as Promise<T> & { status?: string; value?: T; reason?: unknown };
  marks.status = "pending";
  promise.then(
    (value) => {
      marks.status = "fulfilled";
      marks.value = value;
    },
    (reason: unknown) => {
      marks.status = "rejected";
      marks.reason = reason;
    },
  );
  return promise;
};

/** The MDX pages of a site; `createMdxPages` makes it. */
export interface MdxPages {
  /** Whether a file is one of the MDX pages. */
  readonly isMdx: (file: string) => boolean;
  /**
   * Loads a page's script, for a route to await before it renders the page: on the server, which
   * then prerenders it whole, and on a visit that starts in the browser. Resolves at once for a file
   * that is no MDX page.
   */
  readonly load: (file: string) => Promise<void>;
  /**
   * The page, for `DocPage`'s `body`, drawn with `components`. Where its script has not loaded, as
   * while a prerendered page is hydrated, the HTML that is already there stays until it has.
   */
  readonly Page: ComponentType<{ readonly file: string; readonly components: MdxComponentMap }>;
}

type PageComponent = MdxModule["default"];

interface PageProps {
  readonly file: string;
  readonly components: MdxComponentMap;
}

/** A page, drawn once its script has loaded: React's `use` suspends until then. */
const Content = ({
  request,
  file,
  components,
}: PageProps & { readonly request: (file: string) => Promise<PageComponent> }) => {
  const Drawn = use(request(file));
  // oxlint-disable-next-line react/static-components -- one component per file, kept with its promise
  return <Drawn components={components} />;
};

/** The MDX pages of a site, from the loader of each file, by the file's path. */
export const createMdxPages = (
  modules: Readonly<Record<string, () => Promise<MdxModule>>>,
): MdxPages => {
  const pages = new Map<string, Promise<PageComponent>>();

  const request = (file: string): Promise<PageComponent> => {
    const known = pages.get(file);
    if (known !== undefined) return known;
    const loader = modules[file];
    if (loader === undefined) throw new Error(`The documentation has no MDX file ${file}`);
    const page = tracked(loader().then((module) => module.default));
    pages.set(file, page);
    return page;
  };

  const isMdx = (file: string): boolean => Object.hasOwn(modules, file);

  const load = async (file: string): Promise<void> => {
    if (isMdx(file)) await request(file);
  };

  const Page = ({ file, components }: PageProps) => (
    <Suspense fallback={null}>
      <Content request={request} file={file} components={components} />
    </Suspense>
  );

  return { isMdx, load, Page };
};
