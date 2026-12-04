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
  const [height, setHeight] = useState(0);
  const srcDoc = useMemo(() => withLinkTarget(html), [html]);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  const handleLoad = () => {
    observerRef.current?.disconnect();
    const root = frameRef.current?.contentDocument?.documentElement;
    if (!root) return;
    const measure = () => setHeight(root.scrollHeight);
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
        height: height || 200,
        border: 0,
      }}
    />
  );
}
