// Export des mesures : chaque affichage de la page (ou relevé) remet à jour ce qui est disponible.
import { reactive } from 'vue';

export const EXPORT = reactive({ n: 0 });
export const renderReports = () => { EXPORT.n += 1; };
