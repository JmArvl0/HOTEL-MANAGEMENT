import type { AnchorHTMLAttributes, Ref } from "react";
type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string | { pathname?: string }; prefetch?: boolean; replace?: boolean; scroll?: boolean; ref?: Ref<HTMLAnchorElement> };
/** next/link without a router: an ordinary anchor. shell.tsx decides what a click does. */
export default function Link({ href, prefetch, replace, scroll, ...rest }: Props) {
  void prefetch; void replace; void scroll;
  return <a href={typeof href === "string" ? href : href.pathname ?? "#"} {...rest} />;
}
