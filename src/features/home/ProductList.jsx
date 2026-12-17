import { PRODUCTS } from './domain/products.js'
import './WarpCarousel.css'

// Also available when the optional renderer chunk fails to load.
export default function ProductList() {
  return (
    <ul className="wc-list" aria-label="Products">
      {PRODUCTS.map(product => (
        <li className="wc-caption" key={product.id}>
          <Caption product={product} />
        </li>
      ))}
    </ul>
  )
}

export function Caption({ product }) {
  return (
    <>
      <div className="wc-cap-head">
        {product.logo && (
          <img
            className={product.logo.pixel ? 'wc-logo wc-logo--pixel' : 'wc-logo'}
            src={product.logo.src}
            alt=""
            width="44"
            height="44"
            decoding="async"
          />
        )}
        <div>
          <h3 className="wc-name">{product.name}</h3>
          <p className="wc-kind">{product.kind}</p>
        </div>
      </div>
      <p className="wc-body">{product.body}</p>
      <div className="wc-cap-side">
        <p className="wc-stack">{product.stack.join(' / ')}</p>
        <a className="wc-repo" href={product.repo} target="_blank" rel="noreferrer">
          View on GitHub
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M7 17L17 7M9 7h8v8" />
          </svg>
        </a>
      </div>
    </>
  )
}
