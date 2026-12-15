// Finanzas públicas: public/data/gold/finanzas_publicas.json (lo genera python/import_dipres.py con los
// informes trimestrales de la DIPRES). Montos mensuales en millones de pesos. null si no se pudo cargar.
import { goldLoader } from '../gold/loadGold';

export const loadFiscalData = goldLoader('finanzas_publicas.json');
