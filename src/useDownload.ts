import { useEffect, useState } from 'react';

/** A late render can finish after the editor has switched to a different shot or format. */
export function useDownload(inputs: unknown) {
  const key = JSON.stringify(inputs);
  const [result, setResult] = useState<{ key: string; file: string | Blob }>();
  const file = result?.key === key ? result.file : undefined;
  const [link, setLink] = useState<{ file: Blob; url: string }>();
  useEffect(() => {
    if (!(file instanceof Blob)) return;
    const url = URL.createObjectURL(file);
    setLink({ file, url });
    return () => { URL.revokeObjectURL(url); setLink(undefined); };
  }, [file]);
  const url = typeof file === 'string' ? file : file && link?.file === file ? link.url : undefined;
  return { url, clear: () => setResult(undefined), ready: (file: string | Blob) => setResult({ key, file }) };
}
