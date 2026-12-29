package az.daimi.api.ai;

import java.math.BigDecimal;

public record AdminAiContextDto(
    String venueName,
    long totalCustomers,
    long activeStampCards,
    long completedRewards,
    long activeCustomers30d,
    Long returningCustomers90d,
    long topCustomersCount,
    String topCustomersDefinition,
    BigDecimal bonusLiabilityAzn,
    BigDecimal totalPaidAzn,
    Long activeCampaignLogs,
    Long recentCampaignLogs30d,
    BigDecimal recentBonusAwardedAzn,
    BigDecimal recentBonusRedeemedAzn,
    boolean metricsSampled
) {}
