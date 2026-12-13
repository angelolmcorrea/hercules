-- Up Migration

-- Demonstração em vídeo (MP4 3D em loop). Quando preenchido, a UI toca o vídeo;
-- demo_imagens (par de JPGs) continua como alternativa para exercícios sem vídeo.
-- thumb_url segue sendo a miniatura (agora um WebP quadrado 256x256 para os de vídeo).
ALTER TABLE exercicios ADD COLUMN demo_video_url text;

-- Down Migration

ALTER TABLE exercicios DROP COLUMN demo_video_url;
