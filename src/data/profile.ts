import type { z } from 'astro/zod';
import { profileSchema } from '../content.config';

// `satisfies` catches mistakes in `npm run check`; `parse` catches them again in `npm run build`.
const data = {
  name: 'Sercan Çelenk',
  headline:
    'Expert Software Engineer at Trendyol Group — distributed systems, event-driven architecture and AI tooling',
  location: 'İzmir, Türkiye',
  // `{years}` is filled in at build time from the earliest experience start (see src/lib/content.ts).
  intro:
    '{years}+ years building software in startups and enterprise-scale organisations: high-throughput, event-driven backend systems and tools that help engineers do their best work.',
  about: [
    'I have been building software for {years}+ years, since 2008, in both startups and enterprise-scale organisations: mostly in Java, and also in Kotlin, Go, Scala, Ruby and Python. Today I am an Expert Software Engineer at Trendyol Group, working on event-driven, domain-driven systems that process large volumes of data on Apache Kafka.',
    'Before Trendyol I spent several years at Turkcell Technology on the backends of consumer products such as the Fizy music platform and the Dergilik magazine platform, including reactive messaging that handled more than 250,000 concurrent WebSocket connections on a single machine.',
    'My recent side projects focus on AI-assisted developer tooling and local-first software. I keep learning new fields, languages and ideas, and I like to pass on what I learn, through talks, open-source tools and a hands-on bootcamp for engineers moving to senior level.',
    'Outside work I play guitar and football, enjoy driving, and read about politics.',
  ],
  description:
    'Expert Software Engineer at Trendyol Group with {years}+ years in distributed systems, event-driven architecture and AI tooling. Projects, experience and CV.',
  email: 'sercancelenk@gmail.com',
  links: {
    github: 'https://github.com/sercancelenk',
    linkedin: 'https://www.linkedin.com/in/sercancelenk/',
    // Also the source of the feed used by `npm run writing:sync`.
    medium: 'https://medium.com/@sercan.celenk',
  },
  focus: [
    'Event-driven architecture',
    'Domain-driven design',
    'Apache Kafka',
    'Reactive programming',
    'High-throughput backend systems',
    'Java / Kotlin / Go',
    'AI-assisted developer tooling',
  ],
  education: { school: 'Selçuk University', field: 'Computer Engineering', start: 2003, end: 2008 },
  languages: ['English'],
  skills: [
    { group: 'Languages', items: ['Java', 'Kotlin', 'Go', 'Scala', 'Ruby', 'Python', 'TypeScript', 'Swift'] },
    {
      group: 'Architecture & practices',
      items: [
        'Event-driven architecture',
        'Domain-driven design',
        'Microservices',
        'Reactive programming',
        'Functional programming',
        'Distributed and batch processing',
        'Design patterns',
        'Clean code',
      ],
    },
    {
      group: 'Messaging & data',
      items: [
        'Apache Kafka',
        'Kafka Connect',
        'Debezium (CDC)',
        'Schema Registry (Avro, Protobuf)',
        'PostgreSQL',
        'Couchbase',
        'MySQL',
        'Redis (Cluster, Sentinel, sharding)',
        'Hazelcast',
        'Ehcache',
        'Solr',
        'Cassandra',
      ],
    },
    {
      group: 'Frameworks',
      items: [
        'Spring Boot',
        'Spring WebFlux',
        'Spring Cloud',
        'Spring Data',
        'Spring Security (OAuth, JWT)',
        'Hibernate',
        'Project Reactor',
        'Quarkus',
        'GraalVM',
        'Sinatra',
        'Rails',
      ],
    },
    { group: 'Testing', items: ['JUnit', 'Mockito', 'PITest', 'Spring REST Docs', 'Cucumber'] },
    {
      group: 'Platform & delivery',
      items: ['Kubernetes', 'Istio', 'Docker', 'OpenShift', 'GitLab CI', 'Jenkins', 'ELK', 'Consul'],
    },
    {
      group: 'AI tooling',
      items: ['LLM applications', 'RAG', 'OpenAI API', 'LangChain', 'LlamaIndex', 'Ollama', 'Chainlit'],
    },
  ],
  cv: { pdfPath: '/cv.pdf', fileName: 'Sercan-Celenk-CV.pdf' },
} satisfies z.input<typeof profileSchema>;

export const profile = profileSchema.parse(data);
