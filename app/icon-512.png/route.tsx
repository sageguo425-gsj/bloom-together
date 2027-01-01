import { ImageResponse } from 'next/og';

export const runtime = 'edge';

export function GET() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#2e5e34,#5a9367)', borderRadius: '22%' }}>
        <div style={{ fontSize: 266, color: '#fff', fontWeight: 800 }}>B</div>
      </div>
    ),
    { width: 512, height: 512 }
  );
}
