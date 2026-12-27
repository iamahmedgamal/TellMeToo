package lab.qnasocial.core;

import java.util.List;
import java.util.Arrays;
import java.util.Collections;

/** Presentation only; it does not grant access to any LabStore operation. */
public final class ProductNavigation {
    private ProductNavigation() {}
    public enum Tab { FEED, INBOX, CREATE, PROFILE }
    public static List<Tab> tabsFor(String actor) {
        if (LabStore.MODERATOR.equals(actor)) return Collections.unmodifiableList(Arrays.asList(Tab.INBOX, Tab.PROFILE));
        if (LabStore.RECEIVER.equals(actor) || LabStore.VISITOR.equals(actor))
            return Collections.unmodifiableList(Arrays.asList(Tab.FEED, Tab.INBOX, Tab.CREATE, Tab.PROFILE));
        return Collections.emptyList();
    }
    public static Tab initialTab(String actor) {
        return LabStore.VISITOR.equals(actor) ? Tab.FEED : Tab.INBOX;
    }
    public static boolean settingsVisible(Tab tab, boolean requested) {
        return requested && tab == Tab.PROFILE;
    }
}
