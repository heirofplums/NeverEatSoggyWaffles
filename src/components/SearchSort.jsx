import React from 'react';
import { tt } from '../i18n.js';

/** Search box (sorting moved to the per-view SortMenu on the right). */
export default function SearchSort({ search, setSearch }) {
  return (
    <input className="search" placeholder={tt('검색', 'Search')} value={search}
      onChange={e => setSearch(e.target.value)} />
  );
}
