export const searchKey = value => String(value ?? '')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}\p{M}]+/gu, '');
