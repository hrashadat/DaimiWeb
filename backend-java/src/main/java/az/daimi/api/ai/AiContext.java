package az.daimi.api.ai;

import java.math.BigDecimal;
import java.util.List;

public final class AiContext {
    private AiContext() {}

    public record Customer(
        String customerName,
        BigDecimal totalPaidAzn,
        List<CustomerVenue> venues,
        List<ActiveOffer> activeOffers
    ) {}

    public record CustomerVenue(
        String restaurantName,
        int stampsCount,
        int stampGoal,
        boolean rewardUnlocked,
        BigDecimal bonusBalanceAzn,
        BigDecimal totalPaidAzn
    ) {}

    public record ActiveOffer(String restaurantName, String title, String message, String expiresAt) {}

    public record AdminVenue(
        String venueName,
        long customerCards,
        long activeCustomers30d,
        BigDecimal activeRate30dPercent,
        long completedCards,
        BigDecimal stampCompletionRatePercent,
        BigDecimal averageStamps,
        BigDecimal totalPaidAzn,
        long activeCampaigns,
        boolean metricsSampled
    ) {}
}
