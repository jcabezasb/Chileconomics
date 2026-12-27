import Enlace from '../../app/linea/Enlace';
import { BLOG_POST_PATHS } from '../../app/routes';
import { BLOG_POSTS } from './posts';

const BlogSection = ({ ir }) => (
    <section className="blog-section">
        <p className="blog-subtitle">
            Ideas económicas claras, visuales y directas. Primer paso: entender el precio como el gran coordinador.
        </p>
        <div className="blog-list">
            {BLOG_POSTS.map((post) => (
                <Enlace key={post.slug} className="blog-link" href={BLOG_POST_PATHS[post.slug]} ir={ir}>
                    <div className="blog-link-meta">
                        <span className="blog-tag">{post.series}</span>
                        <span>{post.time}</span>
                    </div>
                    <h2 className="blog-link-title">{post.title}</h2>
                    <p className="blog-link-excerpt">{post.excerpt}</p>
                    <span className="blog-link-cta">Leer artículo</span>
                </Enlace>
            ))}
        </div>
    </section>
);

export default BlogSection;
