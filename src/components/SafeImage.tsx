import { useState, type ImgHTMLAttributes } from 'react';

/** <img> that falls back to a branded gradient if the remote photo fails. */
export function SafeImage(props: ImgHTMLAttributes<HTMLImageElement>) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        role="img"
        aria-label={props.alt}
        className={`${props.className ?? ''} bg-gradient-to-br from-navy-100 via-navy-50 to-gold-light`}
      />
    );
  }
  return <img loading="lazy" decoding="async" {...props} onError={() => setFailed(true)} />;
}
