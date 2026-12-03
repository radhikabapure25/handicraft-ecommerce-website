import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OVER_QUERY_LIMIT') || msg.includes('REQUEST_DENIED')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

createRoot(document.getElementById('root')!).render(<App />);
