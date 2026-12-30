-- A message waiting for review keeps the prompt link it came through, so it still has its question once it is let in.
ALTER TABLE held ADD COLUMN prompt INTEGER;
