import { lazy, Suspense, type SVGProps } from "react";

const AnyGlyph = lazy(() => import("./allIcons"));

/** A Lucide icon by name; the full set is fetched the first time one is drawn. */
export function ProjectGlyph({ name, ...props }: SVGProps<SVGSVGElement> & { name: string }) {
  return (
    <Suspense fallback={<svg aria-hidden {...props} />}>
      <AnyGlyph name={name} {...props} />
    </Suspense>
  );
}
