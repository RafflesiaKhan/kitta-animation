import { useState } from 'react';

/** Fills a script box from a text file. */
export function ImportScript({ script, onScript }: { script: string; onScript: (script: string) => void }) {
  const [error, setError] = useState('');
  return <>
    <label className="pill perf-file">Import .txt<input type="file" accept=".txt,text/plain" onChange={async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      try {
        if (file.size > 120000) throw Error();
        const text = (await file.text()).replace(/\r\n?/g, '\n');
        if (text.length > 30000) throw Error();
        if (!script || window.confirm('Replace this script with the imported text?')) onScript(text);
        setError('');
      } catch { setError('Choose a UTF-8 text file under 30,000 characters.'); }
    }}/></label>
    {error && <p role="alert" className="error">{error}</p>}
  </>;
}
