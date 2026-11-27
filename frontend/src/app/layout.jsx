import { headers } from 'next/headers';
import App from '@/App';
import '@/styles.css';

export const metadata = {
  title: 'API',
  description: 'Бичгээр болон Voice ажлаа оруулж, өдрийн хуваариа төлөвлөх туслах.',
};
export const viewport = { themeColor: '#fafafa' };

export default async function RootLayout({ children }) {
  // Request-time rendering lets Next attach the server's per-request CSP nonce.
  await headers();
  return (
    <html lang="mn">
      <body>
        <App>{children}</App>
      </body>
    </html>
  );
}
