// Every Lucide icon. Loaded on demand through glyphs.tsx, so never import this file directly.
import { BoxIcon, icons } from "lucide-react";
import { createElement, type SVGProps } from "react";

const byName = new Map(Object.entries(icons).map(([name, icon]) => [kebab(name), icon]));

function kebab(name: string) {
  return name.replace(/([a-z0-9])([A-Z])|([A-Z])([A-Z][a-z])/g, "$1$3-$2$4").toLowerCase();
}

export const ICON_NAMES = [...byName.keys()];

export default function AnyGlyph({ name, ...props }: SVGProps<SVGSVGElement> & { name: string }) {
  return createElement(byName.get(name) ?? BoxIcon, props);
}
