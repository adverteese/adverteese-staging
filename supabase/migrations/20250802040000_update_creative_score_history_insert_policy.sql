DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'creative_score_history'
          AND policyname = 'Users can insert own creative score history'
    ) THEN
        EXECUTE 'CREATE POLICY "Users can insert own creative score history" ON public.creative_score_history FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id)';
    END IF;
END
$$;
