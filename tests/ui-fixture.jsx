import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../src/App.jsx';
import GenreInput from '../src/components/GenreInput.jsx';
import '../src/theme.css';

function GenreFixture() {
  const [value, setValue] = useState('Rock');
  return <>
    <div className="field" id="genre-fixture" style={{ position: 'fixed', top: '70%', left: 280, width: 240 }}>
      <GenreInput value={value} onChange={event => setValue(event.target.value)} />
    </div>
    <datalist id="dl-genre">{Array.from({ length: 30 }, (_, index) =>
      <option key={index} value={index === 0 ? 'Rock' : `Genre ${index}`} />)}</datalist>
  </>;
}

createRoot(document.getElementById('root')).render(
  new URLSearchParams(location.search).has('genre') ? <GenreFixture /> : <App />
);
