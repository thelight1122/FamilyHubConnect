import { useState } from 'react';
type Props = { asset: string; width: number; height: number; eager?: boolean };
/** Decorative artwork only. Labels, controls and live media stay outside. */
export default function SectionArtwork({ asset, width, height, eager = false }: Props) {
  return <Image key={asset} asset={asset} width={width} height={height} eager={eager} />;
}
function Image({ asset, width, height, eager }: Props) {
  const [failed, setFailed] = useState(false);
  if (failed || !/^[a-z][a-z0-9-]*$/.test(asset)) return null;
  return <img src={'/illustrations/family-hub/fhc-' + asset + '-v01.webp'}
    alt="" width={width} height={height} loading={eager ? 'eager' : 'lazy'}
    decoding="async" onError={() => setFailed(true)}
    style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 20 }} />;
}
