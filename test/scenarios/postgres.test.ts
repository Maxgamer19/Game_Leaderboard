import { startPostgres } from './harness.ts';
import { defineScenarios } from './scenarios.ts';

defineScenarios(startPostgres);
