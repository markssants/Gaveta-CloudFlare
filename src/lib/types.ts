export type Category = {
  id: string;
  name: string;
  emoji: string;
  color: string;
  order: number;
  createdAt: number;
  /** Gaveta em que esta está dentro. Vazio = gaveta de topo */
  parentId?: string | null;
  /** Preenchido nas gavetas criadas pelo agrupamento automático */
  domain?: string;
  /** Fixada na seção "Favoritas" da barra lateral */
  favorite?: boolean;
  /** Importação de backup que criou esta gaveta */
  importId?: string;
};

export type LinkItem = {
  id: string;
  url: string;
  title: string;
  note: string;
  /** null = Caixa de entrada */
  categoryId: string | null;
  favorite: boolean;
  /** Fixado no topo da gaveta em que o link está. Vale só ali, e é zerado se o link mudar de gaveta */
  pinned?: boolean;
  /** Marcado como "Ver depois" */
  later?: boolean;
  /** Marcado como "Importante" */
  important?: boolean;
  /** Quantas vezes foi aberto pelo Gaveta */
  visits?: number;
  lastVisitedAt?: number;
  createdAt: number;
  /** A miniatura fica em users/{uid}/thumbs/{id}, gravada ao salvar */
  hasThumb?: boolean;
  /** Quando a miniatura foi gravada; muda só ao recarregar manualmente */
  thumbAt?: number;
  /** Importação de backup que trouxe este link */
  importId?: string;
};

/** Registro de uma importação de backup (users/{uid}/imports/{id}) */
export type ImportRecord = {
  id: string;
  at: number;
  fileName: string;
  linkCount: number;
  categoryCount: number;
  /** Retrato de cada item como entrou, para saber depois se você mexeu nele */
  linkPrints: Record<string, string>;
  categoryPrints: Record<string, string>;
  undoneAt?: number;
  /** Quantos itens ficaram no lugar ao desfazer, por terem sido mexidos */
  keptLinks?: number;
  keptCategories?: number;
};

export type NewLink = Omit<LinkItem, 'id'>;

export const CATEGORY_COLORS = [
  '#e07a5f',
  '#f2a541',
  '#7fb069',
  '#3d8bd9',
  '#9b72cf',
  '#e05d8f',
  '#3fb0b5',
  '#8a8580',
];

/** Tipo de dado usado ao arrastar um card para outra gaveta */
export const DRAG_LINK = 'application/x-gaveta-link';
/** Tipo de dado usado ao arrastar uma gaveta para dentro de outra */
export const DRAG_FOLDER = 'application/x-gaveta-folder';

/** Gaveta sendo arrastada agora (durante o arraste o navegador não deixa ler o dado) */
export const dragState: { folderId: string | null } = { folderId: null };
