import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './theme.css';

// Follow Electron's nativeTheme (which itself follows Light/Dark/System setting).
const mq = window.matchMedia('(prefers-color-scheme: dark)');
const applyTheme = () => {
  document.documentElement.dataset.theme = mq.matches ? 'dark' : 'light';
};
mq.addEventListener('change', applyTheme);
applyTheme();

createRoot(document.getElementById('root')).render(<App />);
