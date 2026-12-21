package create.diagnostics.mixin;
import create.diagnostics.FrameHistory;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Minecraft.class)
abstract class RenderMixin {
    @Inject(method="renderFrame(Z)V",at=@At("HEAD"),require=0)
    private void createDiagBegin(boolean tick, CallbackInfo ci) {
        FrameHistory.begin((Minecraft)(Object)this);
    }
    @Inject(method="renderFrame(Z)V",at=@At("RETURN"),require=0)
    private void createDiagEnd(boolean tick, CallbackInfo ci) {
        FrameHistory.end();
    }
}
