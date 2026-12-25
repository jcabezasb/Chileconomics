import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { useScrollTrigger } from './precio/hooks';
import { demandRows, supplyRows } from './precio/mercado';
import CurveAnimationBlock from './precio/CurveAnimationBlock';
import EquilibriumBlock from './precio/EquilibriumBlock';
import MarketShiftBlock from './precio/MarketShiftBlock';
import DollarExampleBlock from './precio/DollarExampleBlock';
import QuizBlock from './precio/QuizBlock';
import '../../styles/blogPost.css';

const BlogPostPriceCoordinator = () => {
    const [introRef, introVisible] = useScrollTrigger(0.25);

    return (
        <main className="container">
            <article className="blog-post">
                <header className="blog-post-header">
                    <a className="blog-post-back" href="/blog">Volver al blog</a>
                    <div className="blog-story-meta">
                        <span className="blog-tag">Serie 01</span>
                        <span className="blog-time">Lectura breve</span>
                    </div>
                    <h1 className="blog-post-title">El precio como coordinador</h1>
                    <p className="blog-post-lead">
                        El precio resume información dispersa: escasez, costos y valoraciones. Es el número que
                        permite que millones de decisiones descentralizadas se coordinen sin un plan central.
                    </p>
                </header>

                <section className="blog-post-section">
                    <div className="blog-story-grid">
                        <div className="blog-story-card">
                            <h3>Precio</h3>
                            <p>La señal que ordena qué se produce, cuánto y para quién.</p>
                        </div>
                        <div className="blog-story-card">
                            <h3>Demanda</h3>
                            <p>Cuánto están dispuestos a comprar a cada precio.</p>
                        </div>
                        <div className="blog-story-card">
                            <h3>Oferta</h3>
                            <p>Cuánto están dispuestos a vender a cada precio.</p>
                        </div>
                    </div>
                </section>

                <section
                    className={`blog-post-section reveal${introVisible ? ' is-visible' : ''}`}
                    ref={introRef}
                >
                    <p>
                        La tabla muestra pares (precio, cantidad). Al avanzar, los valores se unen, se convierten
                        en puntos y forman la curva para visualizar la relación entre precio y cantidad.
                    </p>
                </section>

                <CurveAnimationBlock
                    rows={demandRows}
                    kicker="Concepto 01"
                    heading="Demanda: la pendiente negativa"
                    description="A mayor precio, menor cantidad demandada. Esta relación inversa se ve en una tabla simple y luego toma forma como curva."
                    quantityLabel="Cantidad Demandada"
                    curveTitle="Curva de demanda"
                />
                <CurveAnimationBlock
                    rows={supplyRows}
                    kicker="Concepto 02"
                    heading="Oferta: la pendiente positiva"
                    description="A mayor precio, mayor cantidad ofrecida. La relación directa se observa en una tabla y luego se convierte en curva."
                    quantityLabel="Cantidad Ofertada"
                    curveTitle="Curva de oferta"
                    curveColor="var(--serie-2)"
                />
            <EquilibriumBlock demand={demandRows} supply={supplyRows} />
            <MarketShiftBlock demand={demandRows} supply={supplyRows} shift={3} />
            <DollarExampleBlock demand={demandRows} supply={supplyRows} />
            <QuizBlock />
            <footer className="blog-post-footer">
                <a className="blog-post-back" href="/blog">Volver al blog</a>
            </footer>
        </article>
            <Analytics />
            <SpeedInsights />
        </main>
    );
};

export default BlogPostPriceCoordinator;
