import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { VcsPrototype } from '@/app/App';
import { DesignSystemReference, isReferencePath } from '@/app/reference';

// /design-system/* serves the approved M1 design-system pages (reviewer reference, outside the product app).
const Root = isReferencePath(location.pathname) ? DesignSystemReference : VcsPrototype;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
