-- AlterTable
ALTER TABLE "metric_definitions" ADD COLUMN     "higher_is_better" BOOLEAN NOT NULL DEFAULT true;

-- Lower-is-better indicators
UPDATE "metric_definitions" SET "higher_is_better" = false WHERE "key" IN ('vigilance_decrement','inter_find_interval_slope','idle_count','idle_total_ms','late_miss_ratio','oneback_mean_rt_ms','oneback_false_alarm_rate');
