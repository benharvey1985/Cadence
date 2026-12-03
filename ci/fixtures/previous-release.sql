--
-- PostgreSQL database dump
--

\restrict cadencefixture

-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: drizzle; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA drizzle;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: __drizzle_migrations; Type: TABLE; Schema: drizzle; Owner: -
--

CREATE TABLE drizzle.__drizzle_migrations (
    id integer NOT NULL,
    hash text NOT NULL,
    created_at bigint
);


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE; Schema: drizzle; Owner: -
--

CREATE SEQUENCE drizzle.__drizzle_migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: drizzle; Owner: -
--

ALTER SEQUENCE drizzle.__drizzle_migrations_id_seq OWNED BY drizzle.__drizzle_migrations.id;


--
-- Name: activity_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    workout_log_id uuid,
    privacy text DEFAULT 'private'::text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: club_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.club_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    club_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    joined_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: clubs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clubs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    description text,
    created_by uuid NOT NULL,
    is_public boolean DEFAULT true NOT NULL,
    member_count integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: friendships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.friendships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    requester_id uuid NOT NULL,
    addressee_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sender_id uuid NOT NULL,
    receiver_id uuid NOT NULL,
    body text NOT NULL,
    read_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: plan_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    description text,
    distance_km numeric(6,2) NOT NULL,
    default_duration_weeks integer NOT NULL,
    default_days_per_week integer NOT NULL,
    config jsonb NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: plan_weeks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan_weeks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    plan_id uuid NOT NULL,
    week_number integer NOT NULL,
    phase text NOT NULL,
    total_mileage numeric(6,2),
    is_recovery_week boolean DEFAULT false NOT NULL,
    is_adjusted boolean DEFAULT false NOT NULL,
    adjustment_metadata jsonb,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: plan_workouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan_workouts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    plan_week_id uuid NOT NULL,
    day_index integer NOT NULL,
    workout_type text NOT NULL,
    description text,
    distance_km numeric(6,2),
    duration_minutes integer,
    pace_target text,
    is_completed boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    template_id uuid NOT NULL,
    name text NOT NULL,
    race_date date NOT NULL,
    days_per_week integer NOT NULL,
    duration_weeks integer NOT NULL,
    experience_level text,
    preferred_long_run_day integer,
    target_race_pace text,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refresh_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    revoked boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    name text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    is_admin boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: workout_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workout_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workout_log_id uuid NOT NULL,
    user_id uuid NOT NULL,
    body text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: workout_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workout_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    plan_workout_id uuid,
    date date NOT NULL,
    distance_km numeric(6,2) NOT NULL,
    duration_minutes integer NOT NULL,
    perceived_effort integer,
    notes text,
    heart_rate_avg integer,
    heart_rate_max integer,
    elevation_gain integer,
    temperature integer,
    weather_conditions text,
    route_name text,
    shoes text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: __drizzle_migrations id; Type: DEFAULT; Schema: drizzle; Owner: -
--

ALTER TABLE ONLY drizzle.__drizzle_migrations ALTER COLUMN id SET DEFAULT nextval('drizzle.__drizzle_migrations_id_seq'::regclass);


--
-- Data for Name: __drizzle_migrations; Type: TABLE DATA; Schema: drizzle; Owner: -
--

COPY drizzle.__drizzle_migrations (id, hash, created_at) FROM stdin;
1	a5f3e326672bf4a4a8de8b736a33058790f4d2a9dd82cca3fc990602e55e2387	1784307177350
2	9b83a77b3572c708c5a88f149f04324214026c17b7fdf5369e0b26f9abc710ea	1795733261152
\.


--
-- Data for Name: activity_entries; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.activity_entries (id, user_id, workout_log_id, privacy, created_at) FROM stdin;
\.


--
-- Data for Name: club_members; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.club_members (id, club_id, user_id, role, joined_at) FROM stdin;
\.


--
-- Data for Name: clubs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.clubs (id, name, description, created_by, is_public, member_count, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: friendships; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.friendships (id, requester_id, addressee_id, status, created_at) FROM stdin;
\.


--
-- Data for Name: messages; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.messages (id, sender_id, receiver_id, body, read_at, created_at) FROM stdin;
\.


--
-- Data for Name: plan_templates; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.plan_templates (id, name, description, distance_km, default_duration_weeks, default_days_per_week, config, created_at, updated_at) FROM stdin;
00000000-0000-4000-8000-000000000010	Legacy 5K	\N	5.00	8	3	{}	2025-01-01 00:00:00	2025-01-01 00:00:00
\.


--
-- Data for Name: plan_weeks; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.plan_weeks (id, plan_id, week_number, phase, total_mileage, is_recovery_week, is_adjusted, adjustment_metadata, created_at, updated_at) FROM stdin;
00000000-0000-4000-8000-000000000012	00000000-0000-4000-8000-000000000011	1	base	\N	f	f	\N	2025-01-01 00:00:00	2025-01-01 00:00:00
\.


--
-- Data for Name: plan_workouts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.plan_workouts (id, plan_week_id, day_index, workout_type, description, distance_km, duration_minutes, pace_target, is_completed, created_at, updated_at) FROM stdin;
00000000-0000-4000-8000-000000000013	00000000-0000-4000-8000-000000000012	1	easy_run	\N	5.00	\N	\N	f	2025-01-01 00:00:00	2025-01-01 00:00:00
\.


--
-- Data for Name: plans; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.plans (id, user_id, template_id, name, race_date, days_per_week, duration_weeks, experience_level, preferred_long_run_day, target_race_pace, status, created_at, updated_at) FROM stdin;
00000000-0000-4000-8000-000000000011	00000000-0000-4000-8000-000000000001	00000000-0000-4000-8000-000000000010	Legacy Plan	2026-06-01	3	8	\N	\N	\N	active	2025-01-01 00:00:00	2025-01-01 00:00:00
\.


--
-- Data for Name: refresh_tokens; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.refresh_tokens (id, user_id, token_hash, expires_at, revoked, created_at) FROM stdin;
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.users (id, email, password_hash, name, created_at, updated_at, is_admin, is_active) FROM stdin;
00000000-0000-4000-8000-000000000001	legacy@example.test	legacy-hash	Legacy Runner	2025-01-01 00:00:00	2025-01-01 00:00:00	f	t
\.


--
-- Data for Name: workout_comments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.workout_comments (id, workout_log_id, user_id, body, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: workout_logs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.workout_logs (id, user_id, plan_workout_id, date, distance_km, duration_minutes, perceived_effort, notes, heart_rate_avg, heart_rate_max, elevation_gain, temperature, weather_conditions, route_name, shoes, created_at, updated_at) FROM stdin;
00000000-0000-4000-8000-000000000014	00000000-0000-4000-8000-000000000001	00000000-0000-4000-8000-000000000013	2025-01-06	5.00	30	\N	\N	\N	\N	\N	\N	\N	\N	\N	2025-01-01 00:00:00	2025-01-01 00:00:00
\.


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE SET; Schema: drizzle; Owner: -
--

SELECT pg_catalog.setval('drizzle.__drizzle_migrations_id_seq', 2, true);


--
-- Name: __drizzle_migrations __drizzle_migrations_pkey; Type: CONSTRAINT; Schema: drizzle; Owner: -
--

ALTER TABLE ONLY drizzle.__drizzle_migrations
    ADD CONSTRAINT __drizzle_migrations_pkey PRIMARY KEY (id);


--
-- Name: activity_entries activity_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_entries
    ADD CONSTRAINT activity_entries_pkey PRIMARY KEY (id);


--
-- Name: club_members club_members_club_id_user_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.club_members
    ADD CONSTRAINT club_members_club_id_user_id_unique UNIQUE (club_id, user_id);


--
-- Name: club_members club_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.club_members
    ADD CONSTRAINT club_members_pkey PRIMARY KEY (id);


--
-- Name: clubs clubs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clubs
    ADD CONSTRAINT clubs_pkey PRIMARY KEY (id);


--
-- Name: friendships friendships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_pkey PRIMARY KEY (id);


--
-- Name: friendships friendships_requester_id_addressee_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_requester_id_addressee_id_unique UNIQUE (requester_id, addressee_id);


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);


--
-- Name: plan_templates plan_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_templates
    ADD CONSTRAINT plan_templates_pkey PRIMARY KEY (id);


--
-- Name: plan_weeks plan_weeks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_weeks
    ADD CONSTRAINT plan_weeks_pkey PRIMARY KEY (id);


--
-- Name: plan_weeks plan_weeks_plan_id_week_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_weeks
    ADD CONSTRAINT plan_weeks_plan_id_week_number_unique UNIQUE (plan_id, week_number);


--
-- Name: plan_workouts plan_workouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_workouts
    ADD CONSTRAINT plan_workouts_pkey PRIMARY KEY (id);


--
-- Name: plan_workouts plan_workouts_plan_week_id_day_index_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_workouts
    ADD CONSTRAINT plan_workouts_plan_week_id_day_index_unique UNIQUE (plan_week_id, day_index);


--
-- Name: plans plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_pkey PRIMARY KEY (id);


--
-- Name: refresh_tokens refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: users users_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_unique UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: workout_comments workout_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_comments
    ADD CONSTRAINT workout_comments_pkey PRIMARY KEY (id);


--
-- Name: workout_logs workout_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_logs
    ADD CONSTRAINT workout_logs_pkey PRIMARY KEY (id);


--
-- Name: activity_entries_user_id_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activity_entries_user_id_created_at_index ON public.activity_entries USING btree (user_id, created_at);


--
-- Name: messages_sender_id_receiver_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_sender_id_receiver_id_index ON public.messages USING btree (sender_id, receiver_id);


--
-- Name: activity_entries activity_entries_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_entries
    ADD CONSTRAINT activity_entries_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: activity_entries activity_entries_workout_log_id_workout_logs_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_entries
    ADD CONSTRAINT activity_entries_workout_log_id_workout_logs_id_fk FOREIGN KEY (workout_log_id) REFERENCES public.workout_logs(id) ON DELETE SET NULL;


--
-- Name: club_members club_members_club_id_clubs_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.club_members
    ADD CONSTRAINT club_members_club_id_clubs_id_fk FOREIGN KEY (club_id) REFERENCES public.clubs(id) ON DELETE CASCADE;


--
-- Name: club_members club_members_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.club_members
    ADD CONSTRAINT club_members_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: clubs clubs_created_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clubs
    ADD CONSTRAINT clubs_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: friendships friendships_addressee_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_addressee_id_users_id_fk FOREIGN KEY (addressee_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: friendships friendships_requester_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_requester_id_users_id_fk FOREIGN KEY (requester_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: messages messages_receiver_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_receiver_id_users_id_fk FOREIGN KEY (receiver_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: messages messages_sender_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_sender_id_users_id_fk FOREIGN KEY (sender_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: plan_weeks plan_weeks_plan_id_plans_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_weeks
    ADD CONSTRAINT plan_weeks_plan_id_plans_id_fk FOREIGN KEY (plan_id) REFERENCES public.plans(id) ON DELETE CASCADE;


--
-- Name: plan_workouts plan_workouts_plan_week_id_plan_weeks_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_workouts
    ADD CONSTRAINT plan_workouts_plan_week_id_plan_weeks_id_fk FOREIGN KEY (plan_week_id) REFERENCES public.plan_weeks(id) ON DELETE CASCADE;


--
-- Name: plans plans_template_id_plan_templates_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_template_id_plan_templates_id_fk FOREIGN KEY (template_id) REFERENCES public.plan_templates(id) ON DELETE RESTRICT;


--
-- Name: plans plans_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: refresh_tokens refresh_tokens_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: workout_comments workout_comments_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_comments
    ADD CONSTRAINT workout_comments_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: workout_comments workout_comments_workout_log_id_workout_logs_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_comments
    ADD CONSTRAINT workout_comments_workout_log_id_workout_logs_id_fk FOREIGN KEY (workout_log_id) REFERENCES public.workout_logs(id) ON DELETE CASCADE;


--
-- Name: workout_logs workout_logs_plan_workout_id_plan_workouts_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_logs
    ADD CONSTRAINT workout_logs_plan_workout_id_plan_workouts_id_fk FOREIGN KEY (plan_workout_id) REFERENCES public.plan_workouts(id) ON DELETE SET NULL;


--
-- Name: workout_logs workout_logs_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_logs
    ADD CONSTRAINT workout_logs_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict cadencefixture

