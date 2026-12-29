/** Cartões cinza no lugar da lista enquanto ela carrega. */
function EsqueletoDeCartoes({ rotulo, formato }: { rotulo: string; formato: "dica" | "passeio" }) {
  return (
    <div className="grade-vitrine" role="status" aria-label={rotulo}>
      {[1, 2, 3].map((n) => (
        <div key={n} className={`card esqueleto esqueleto--${formato}`} aria-hidden="true">
          <span className="esqueleto__capa" />
          <span className="esqueleto__linha" />
          <span className="esqueleto__linha esqueleto__linha--curta" />
        </div>
      ))}
    </div>
  );
}

export default EsqueletoDeCartoes;
