import { useEffect, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import styles from './ProjectCatalog.module.css';

export const registries: Record<string, string> = {
  VERRA_VCS: 'Verra VCS', GOLD_STANDARD: 'Gold Standard', ACR: 'ACR',
  CAR: 'CAR', PURO_EARTH: 'Puro.earth', SIMULATED_VERIFIED: 'Simulated registry',
};
export const types: Record<string, string> = {
  REFORESTATION_NATURE: 'Reforestation and nature', CLEAN_ENERGY: 'Clean energy',
  METHANE_CAPTURE: 'Methane capture', CLEAN_COOKSTOVES: 'Clean cookstoves', TECH_REMOVAL: 'Technology removal',
};
export type Project = {
  projectId: string; projectCode: string; name: string; registry: string; projectType: string;
  country: string; region?: string; vintageYear: number; description?: string;
  pricePerTonne: number; currency: string; availableTonnes: number;
};
type Catalog = { notice: string; projects: Project[] };

type Preview = (project: Project) => void;

function ProjectRow({ project: p, preview }: { project: Project; preview?: Preview }) {
  const price = p.pricePerTonne.toLocaleString('en-IN', {
    style: 'currency', currency: p.currency, currencyDisplay: 'code',
  });
  return <article className={styles.project}>
    <div>
      <small>{types[p.projectType] ?? p.projectType} · {p.country}</small>
      <h3>{p.name}</h3>
      <span>{registries[p.registry] ?? p.registry} · {p.projectCode}</span>
    </div>
    <div><small>Price per tonne</small><strong>{price}</strong></div>
    <div><small>Simulated inventory</small><strong>{p.availableTonnes > 0 ?
      p.availableTonnes.toLocaleString('en-IN', { maximumFractionDigits: 9 }) + ' tCO₂e' : 'Out of stock'}</strong></div>
    <details>
      <summary>Project details<span> · {p.projectCode}</span></summary>
      <p>Vintage year {p.vintageYear} · {[p.region, p.country].filter(Boolean).join(', ')} · Simulation only</p>
      {p.description && <p>{p.description}</p>}
    </details>
    {preview && <button className={styles.preview} aria-label={'Preview quote for ' + p.name}
      onClick={() => preview(p)}>Preview quote</button>}
  </article>;
}

export default function ProjectCatalog({ preview, hint }: { preview?: Preview; hint: string }) {
  const [request, setRequest] = useState({ query: '' });
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState('');
  const [validation, setValidation] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api<Catalog>('treasury/projects' + request.query, undefined, controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setCatalog(data); })
      .catch(err => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
        else setError(message(err));
      });
    return () => controller.abort();
  }, [request]);

  function load(query: string) {
    setValidation('');
    setCatalog(undefined);
    setError('');
    setRequest({ query });
  }
  function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, key) => {
      const text = String(value).trim();
      if (text) params.set(key, text);
    });
    const price = params.get('maxPrice');
    if (price && (!/^\d{1,14}(\.\d{1,2})?$/.test(price) || Number(price) >= 2 ** 46)) {
      return setValidation('Use a maximum price from 0 to 70,368,744,177,663.99 with up to two decimals and no commas.');
    }
    if (params.get('country')?.length === 1) return setValidation('Enter the full country name.');
    load(params.size ? '?' + params.toString() : '');
  }

  return <section className="panel" aria-labelledby="catalog-title">
    <h2 id="catalog-title">Simulated project catalog</h2>
    <p>{catalog?.notice ?? 'Illustrative projects only. No live registry connection.'}</p>
    {hint && <p>{hint}</p>}
    <form onSubmit={apply} onReset={() => load('')}>
      <div className={styles.filters}>
        <label>Registry<select name="registry">
          <option value="">All registries</option>
          {Object.entries(registries).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <label>Project type<select name="projectType">
          <option value="">All types</option>
          {Object.entries(types).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <label>Country<input name="country" maxLength={80} placeholder="All countries"/></label>
        <label>Max price per tonne<input name="maxPrice" inputMode="decimal" placeholder="No limit"/></label>
      </div>
      <div className={styles.actions}>
        <button className="prepare">Apply filters</button>
        <button type="reset">Reset filters</button>
        <small>Prices use each project's currency. No conversion.</small>
      </div>
      {validation && <p className="alert" role="alert">{validation} Filters unchanged.</p>}
    </form>
    {error ? <div role="alert"><p>{error}</p><button onClick={() => load(request.query)}>Retry catalog</button></div> :
      !catalog ? <p role="status">Loading projects…</p> : <>
        <p role="status">{catalog.projects.length ? catalog.projects.length +
          (catalog.projects.length === 1 ? ' project' : ' projects') :
          request.query ? 'No matching projects. Try resetting the filters.' : 'No simulated projects are available.'}</p>
        {catalog.projects.map(p => <ProjectRow key={p.projectId} project={p} preview={preview}/>)}
      </>}
  </section>;
}
