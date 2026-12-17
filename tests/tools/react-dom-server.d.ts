// react-dom ships no types here; the food picture sheet only needs this one function.
declare module 'react-dom/server' {
  export function renderToStaticMarkup(element: import('react').ReactNode): string;
}
