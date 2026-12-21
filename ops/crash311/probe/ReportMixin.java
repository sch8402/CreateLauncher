package create.diagnostics.mixin;
import create.diagnostics.FrameHistory;
import net.minecraft.CrashReport;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(CrashReport.class)
abstract class ReportMixin {
    @Inject(method="getFriendlyReport(Lnet/minecraft/ReportType;Ljava/util/List;)Ljava/lang/String;",
            at=@At("RETURN"),cancellable=true,require=0)
    private void createDiagReport(CallbackInfoReturnable<String> ci) {
        try {
            ci.setReturnValue(ci.getReturnValue()+FrameHistory.snapshot());
        } catch (RuntimeException ignored) { /* preserve the original report */ }
    }
}
