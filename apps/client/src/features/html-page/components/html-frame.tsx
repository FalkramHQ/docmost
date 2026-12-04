import { useEffect, useMemo, useRef, useState } from "react";
import { HTML_PAGE_SANDBOX, withLinkTarget } from "../sandbox";

interface HtmlFrameProps {
  html: string;
  title: string;
}

/** Renders a stored HTML document in an isolated frame that grows to fit its content. */
export function HtmlFrame({ html, title }: HtmlFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const srcDoc = useMemo(() => withLinkTarget(html), [html]);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  const handleLoad = () => {
    observerRef.current?.disconnect();
    const doc = frameRef.current?.contentDocument;
    const root = doc?.documentElement;
    if (!root) return;
    // scrollHeight never drops below the frame's own height, so measure the document box to let it shrink too.
    // body.scrollHeight catches content that overflows the box (absolute positioning, negative margins).
    const measure = () =>
      setHeight(
        Math.ceil(
          Math.max(root.getBoundingClientRect().height, doc.body?.scrollHeight ?? 0),
        ),
      );
    measure();
    // Re-measure when web fonts, images or styles change the content size.
    observerRef.current = new ResizeObserver(measure);
    observerRef.current.observe(root);
  };

  return (
    <iframe
      ref={frameRef}
      title={title}
      srcDoc={srcDoc}
      sandbox={HTML_PAGE_SANDBOX}
      referrerPolicy="no-referrer"
      onLoad={handleLoad}
      style={{
        display: "block",
        width: "100%",
        height: height ?? 200,
        border: 0,
      }}
    />
  );
}
